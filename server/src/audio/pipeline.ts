import fs from 'node:fs';
import path from 'node:path';
import {
  applyPronunciation,
  isSentenceFinal,
  type Segment,
} from '../../../shared/language';
import { db, newId, persist } from '../db';
import { env } from '../env';
import { activeProvider, listVoices, pickVoiceForLanguage } from '../speech';
import { STYLE_PRESETS, type SynthesizeRequest, type TtsProvider, type TtsVoice } from '../speech/types';
import type { GeneratedAudio, Job, JobChunk, PauseMode, PitchMode } from '../types';
import { concatWavs, makeSilence, masterAudio, processClip } from './ffmpeg';

const PITCH_SEMITONES: Record<PitchMode, number> = { low: -2.5, normal: 0, high: 2.5 };
const PAUSE_BASE_MS: Record<PauseMode, number> = { short: 150, normal: 320, long: 560 };

/**
 * How many chunks are synthesised at the same time. Long narration is split
 * into many chunks; rendering them in parallel is what keeps a 100k-character
 * script quick instead of serial. Kept small because the container has 1 vCPU
 * and each clip runs an ffmpeg pass.
 */
const CHUNK_CONCURRENCY = Math.max(
  1,
  Math.min(6, Number(process.env.TTS_CONCURRENCY ?? 3) || 3),
);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function uniquePush(target: string[], value?: string) {
  if (value && !target.includes(value)) target.push(value);
}

interface ChunkPlan {
  single?: TtsVoice;
  parts: Array<{ segment: Segment; voice: TtsVoice }>;
  warnings: string[];
}

/**
 * Decide how a chunk is voiced.
 *
 * Preferred path (what the brief asks for): when the provider offers a
 * multilingual voice that covers every language present in the chunk, the whole
 * chunk is synthesised in ONE request so Telugu and English share the same
 * prosody and there is no unnatural seam.
 *
 * Otherwise every language run gets its own native voice and the clips are
 * stitched with matched loudness and controlled pauses.
 */
function planChunk(
  chunk: JobChunk,
  provider: TtsProvider,
  voices: TtsVoice[],
  primaryVoiceId: string,
  languageVoices: Record<string, string | undefined>,
  forceLanguageVoices = false,
): ChunkPlan {
  const warnings: string[] = [];
  const segments = chunk.segments.filter((segment) => segment.text.trim().length > 0);
  const languages = Array.from(new Set(segments.map((segment) => segment.lang)));

  const uniformEmphasis = segments.every((segment) => Boolean(segment.emphasis)) || segments.every((segment) => !segment.emphasis);
  const noExplicitPause = segments.every((segment) => !segment.pauseAfterMs);

  if (!forceLanguageVoices && provider.capabilities.mixedInOneRequest && noExplicitPause && uniformEmphasis && segments.length > 1) {
    const bilingual = voices.find((voice) => languages.every((lang) => voice.languages.includes(lang)));
    if (bilingual) {
      return { single: bilingual, parts: [], warnings };
    }
  }

  const parts: ChunkPlan['parts'] = [];
  for (const segment of segments) {
    const preferred = languageVoices[segment.lang] || primaryVoiceId;
    const { voice, warning } = pickVoiceForLanguage(voices, segment.lang, preferred);
    if (!voice) {
      throw new Error(
        warning ||
          `No ${segment.lang.toUpperCase()} voice is available from ${provider.label}. Configure a provider that supports it.`,
      );
    }
    uniquePush(warnings, warning);
    parts.push({ segment, voice });
  }
  return { parts, warnings };
}

async function synthesizeWithRetry(provider: TtsProvider, request: SynthesizeRequest, attempts = 3) {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await provider.synthesize(request);
    } catch (error) {
      lastError = error as Error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
      }
    }
  }
  throw lastError ?? new Error('Speech synthesis failed');
}

function safeRemove(dir: string) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

export interface RenderOptions {
  jobId: string;
}

/**
 * Render a job: synthesise each chunk, stitch clips, master the file and store
 * it. Chunk-level failures are recorded per chunk so the user can retry only
 * what failed instead of restarting the whole project.
 */
export async function renderJob(jobId: string): Promise<void> {
  const job = db.jobs.find((item) => item.id === jobId);
  if (!job) return;
  if (job.status === 'completed' || job.status === 'cancelled') return;

  const provider = activeProvider();
  if (job.providerId !== provider.id) {
    job.warnings.push(
      `This job was queued with “${job.providerLabel}”, but “${provider.label}” is now the active provider. Audio is generated with the active provider.`,
    );
    job.providerId = provider.id;
    job.providerLabel = provider.label;
  }

  job.status = 'running';
  job.startedAt = job.startedAt ?? new Date().toISOString();
  job.error = undefined;
  persist();

  const workDir = path.join(env.workDir, job.id);
  fs.mkdirSync(workDir, { recursive: true });

  const settings = job.settings;
  const preset = STYLE_PRESETS[settings.style] ?? STYLE_PRESETS.natural;
  const effectiveSpeed = clamp((settings.speed || 1) * preset.rate, 0.5, 2);
  const effectivePitch = clamp(PITCH_SEMITONES[settings.pitch] + preset.pitch, -8, 8);
  const gainDb = clamp(((settings.volume ?? 1) - 1) * 12, -12, 12);
  const basePause = PAUSE_BASE_MS[settings.pause] ?? PAUSE_BASE_MS.normal;

  const providerSpeed = provider.capabilities.nativeSpeed ? effectiveSpeed : 1;
  const pipelineSpeed = provider.capabilities.nativeSpeed ? 1 : effectiveSpeed;
  const providerPitch = provider.capabilities.nativePitch ? effectivePitch : 0;
  const pipelinePitch = provider.capabilities.nativePitch ? 0 : effectivePitch;
  const providerVolume = provider.capabilities.nativeVolume ? gainDb : 0;
  const pipelineGain = provider.capabilities.nativeVolume ? 0 : gainDb;

  let voices: TtsVoice[] = [];
  try {
    voices = await listVoices();
  } catch (error) {
    job.status = 'failed';
    job.error = `Could not load voices from ${provider.label}: ${(error as Error).message}`;
    job.finishedAt = new Date().toISOString();
    persist();
    return;
  }

  const warnings: string[] = [...job.warnings];
  // Promise-based so parallel chunks never write the same silence file twice.
  const silenceCache = new Map<number, Promise<string>>();

  const silenceFor = (ms: number): Promise<string> => {
    const rounded = Math.round(ms / 10) * 10;
    const cached = silenceCache.get(rounded);
    if (cached) return cached;
    const promise = (async () => {
      const file = path.join(workDir, `silence-${rounded}.wav`);
      if (!fs.existsSync(file)) await makeSilence(file, rounded);
      return file;
    })();
    silenceCache.set(rounded, promise);
    return promise;
  };

  let completed = job.chunks.filter((chunk) => chunk.status === 'done').length;

  const queue = job.chunks.filter(
    (chunk) => !(chunk.status === 'done' && fs.existsSync(path.join(workDir, `chunk-${chunk.index}.wav`))),
  );

  const renderChunk = async (chunk: JobChunk): Promise<void> => {
    chunk.status = 'running';
    chunk.error = undefined;
    persist();

    try {
      const plan = planChunk(
        chunk,
        provider,
        voices,
        settings.primaryVoiceId,
        settings.languageVoices as Record<string, string | undefined>,
        settings.forceLanguageVoices === true,
      );
      for (const warning of plan.warnings) uniquePush(warnings, warning);

      const clips: string[] = [];
      let clipCounter = 0;

      const renderPart = async (text: string, voice: TtsVoice, lang: Segment['lang'], emphasis?: boolean) => {
        const result = await synthesizeWithRetry(provider, {
          text,
          voice,
          lang,
          speed: providerSpeed,
          pitchSemitones: providerPitch,
          volumeDb: providerVolume,
          style: settings.style,
          emphasis,
        });
        const raw = path.join(workDir, `raw-${chunk.index}-${clipCounter}.${result.extension}`);
        fs.writeFileSync(raw, result.audio);
        const processed = path.join(workDir, `clip-${chunk.index}-${clipCounter}.wav`);
        await processClip(raw, processed, {
          speed: pipelineSpeed,
          pitchSemitones: pipelinePitch,
          gainDb: pipelineGain,
        });
        fs.rmSync(raw, { force: true });
        clipCounter += 1;
        return processed;
      };

      if (plan.single) {
        const clip = await renderPart(
          chunk.text,
          plan.single,
          plan.single.lang,
          chunk.segments.every((segment) => segment.emphasis),
        );
        clips.push(clip);
      } else {
        for (const part of plan.parts) {
          const clip = await renderPart(part.segment.text, part.voice, part.segment.lang, part.segment.emphasis);
          clips.push(clip);
          const explicit = part.segment.pauseAfterMs;
          const gap = explicit ?? (isSentenceFinal(part.segment.text) ? basePause : basePause * 0.42);
          if (gap > 30) clips.push(await silenceFor(gap));
        }
      }

      if (!clips.length) throw new Error('Nothing speakable in this chunk');

      const chunkFile = path.join(workDir, `chunk-${chunk.index}.wav`);
      await concatWavs(clips, chunkFile, workDir);
      chunk.status = 'done';
      completed += 1;
    } catch (error) {
      chunk.status = 'failed';
      chunk.attempts += 1;
      chunk.error = (error as Error).message.slice(0, 600);
    }

    job.completedChunks = completed;
    job.progress = Math.min(92, Math.round((completed / Math.max(1, job.totalChunks)) * 90));
    job.warnings = warnings;
    persist();
  };

  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await renderChunk(next);
    }
  };

  const workerCount = Math.max(1, Math.min(CHUNK_CONCURRENCY, queue.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const failed = job.chunks.filter((chunk) => chunk.status === 'failed');
  if (failed.length > 0) {
    job.status = 'failed';
    job.progress = Math.min(92, Math.round((completed / Math.max(1, job.totalChunks)) * 90));
    job.error = `${failed.length} of ${job.totalChunks} part(s) failed. Retry to generate only the failed parts. First error: ${
      failed[0].error ?? 'unknown'
    }`;
    job.finishedAt = new Date().toISOString();
    job.warnings = warnings;
    persist();
    return;
  }

  try {
    // Final assembly: chunks in order, with sentence/paragraph-aware gaps.
    const finalClips: string[] = [];
    for (const chunk of job.chunks) {
      const chunkFile = path.join(workDir, `chunk-${chunk.index}.wav`);
      if (!fs.existsSync(chunkFile)) throw new Error(`Missing rendered part ${chunk.index + 1}`);
      finalClips.push(chunkFile);
      const isLast = chunk.index === job.chunks.length - 1;
      if (!isLast) {
        const gap = chunk.sentenceFinal ? basePause * 1.15 : basePause * 0.6;
        finalClips.push(await silenceFor(gap));
      }
    }

    const stitched = path.join(workDir, 'stitched.wav');
    await concatWavs(finalClips, stitched, workDir);

    const audioId = newId('aud');
    const audioDir = path.join(env.audioDir, job.userId, audioId);
    const master = await masterAudio(stitched, audioDir, {
      normalize: settings.normalize !== false,
      bitrateKbps: 192,
      sampleRate: 48000,
    });

    const files: GeneratedAudio['files'] = {
      wav: path.relative(env.dataDir, master.wavPath),
      mp3: path.relative(env.dataDir, master.mp3Path),
      m4a: path.relative(env.dataDir, master.m4aPath),
    };

    const audio: GeneratedAudio = {
      id: audioId,
      projectId: job.projectId,
      userId: job.userId,
      jobId: job.id,
      title: job.title,
      providerId: job.providerId,
      voiceLabel: job.voiceLabel,
      durationSec: Number(master.durationSec.toFixed(2)),
      characters: job.characters,
      sampleRate: 48000,
      files,
      sizeBytes: master.sizeBytes,
      createdAt: new Date().toISOString(),
    };
    db.audio.push(audio);

    job.status = 'completed';
    job.progress = 100;
    job.audioId = audioId;
    job.durationSec = audio.durationSec;
    job.completedChunks = job.totalChunks;
    job.finishedAt = new Date().toISOString();
    job.warnings = warnings;

    const project = db.projects.find((item) => item.id === job.projectId);
    if (project) {
      project.lastAudioId = audioId;
      project.updatedAt = new Date().toISOString();
    }

    db.usage.push({
      id: newId('use'),
      userId: job.userId,
      kind: 'tts',
      characters: job.characters,
      jobId: job.id,
      createdAt: new Date().toISOString(),
    });

    persist();
    safeRemove(workDir);
  } catch (error) {
    job.status = 'failed';
    job.error = `Audio assembly failed: ${(error as Error).message}`;
    job.finishedAt = new Date().toISOString();
    job.warnings = warnings;
    persist();
  }
}

const running = new Set<string>();

/** Queue a job without blocking the HTTP request. */
export function startJob(jobId: string): void {
  if (running.has(jobId)) return;
  running.add(jobId);
  setTimeout(() => {
    renderJob(jobId)
      .catch((error) => {
        console.error('[pipeline] job crashed', jobId, error);
        const job = db.jobs.find((item) => item.id === jobId);
        if (job) {
          job.status = 'failed';
          job.error = (error as Error).message;
          persist();
        }
      })
      .finally(() => running.delete(jobId));
  }, 10);
}

/** Re-queue only the failed chunks of a job. */
export function retryFailedChunks(jobId: string): Job | undefined {
  const job = db.jobs.find((item) => item.id === jobId);
  if (!job) return undefined;
  let reset = 0;
  for (const chunk of job.chunks) {
    if (chunk.status === 'failed') {
      chunk.status = 'pending';
      chunk.error = undefined;
      reset += 1;
    }
  }
  job.status = 'queued';
  job.error = undefined;
  job.progress = Math.min(90, Math.round((job.chunks.filter((c) => c.status === 'done').length / Math.max(1, job.totalChunks)) * 90));
  persist();
  if (reset > 0 || job.chunks.some((chunk) => chunk.status === 'pending')) startJob(job.id);
  return job;
}

/** Rebuild the speakable text for a job with pronunciation overrides applied. */
export function buildAdjustedText(text: string, entries: Array<{ written: string; spoken: string; caseSensitive: boolean }>) {
  return applyPronunciation(text, entries);
}
