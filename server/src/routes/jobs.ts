import { Router } from 'express';
import { z } from 'zod';
import {
  applyPronunciation,
  chunkSegments,
  detectLanguages,
  segmentText,
  stripControlTokens,
  textStats,
} from '../../../shared/language';
import { retryFailedChunks, startJob } from '../audio/pipeline';
import { requireAuth, type AuthedRequest } from '../auth';
import { db, newId, persist } from '../db';
import { checkGenerationQuota, checkProjectQuota, quotaFor } from '../quota';
import { activeProvider, listVoices } from '../speech';
import type { Job, JobChunk, Project, VoiceSettings } from '../types';

const router = Router();

const settingsSchema = z.object({
  primaryVoiceId: z.string().max(200).default(''),
  languageVoices: z.record(z.string(), z.string()).default({}),
  speed: z.number().min(0.5).max(2).default(1),
  pitch: z.enum(['low', 'normal', 'high']).default('normal'),
  volume: z.number().min(0.2).max(2).default(1),
  pause: z.enum(['short', 'normal', 'long']).default('normal'),
  style: z.enum(['natural', 'conversational', 'professional', 'storytelling', 'educational', 'news']).default('natural'),
  normalize: z.boolean().default(true),
  forceLanguageVoices: z.boolean().default(false),
});

const partSchema = z.object({
  text: z.string().max(200000),
  lang: z.enum(['te', 'en', 'hi', 'ta', 'kn', 'ml']),
  voiceId: z.string().max(200).optional(),
});

const createSchema = z.object({
  text: z.string().max(200000).optional(),
  /** Separate Telugu/English inputs, each spoken with its own voice, in order. */
  parts: z.array(partSchema).max(6).optional(),
  title: z.string().max(160).optional(),
  projectId: z.string().max(120).optional(),
  folderId: z.string().max(120).nullable().optional(),
  settings: settingsSchema,
  usePronunciation: z.boolean().default(true),
});

function present(job: Job) {
  const audio = job.audioId ? db.audio.find((item) => item.id === job.audioId) : undefined;
  return {
    id: job.id,
    projectId: job.projectId,
    title: job.title,
    status: job.status,
    progress: job.progress,
    totalChunks: job.totalChunks,
    completedChunks: job.completedChunks,
    remainingChunks: job.chunks.filter((chunk) => chunk.status !== 'done').length,
    failedChunks: job.chunks.filter((chunk) => chunk.status === 'failed').length,
    characters: job.characters,
    providerLabel: job.providerLabel,
    voiceLabel: job.voiceLabel,
    settings: job.settings,
    warnings: job.warnings,
    error: job.error,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    durationSec: job.durationSec ?? audio?.durationSec,
    audio: audio
      ? {
          id: audio.id,
          durationSec: audio.durationSec,
          sampleRate: audio.sampleRate,
          formats: Object.keys(audio.files),
        }
      : null,
    chunks: job.chunks.map((chunk) => ({
      index: chunk.index,
      chars: chunk.chars,
      status: chunk.status,
      attempts: chunk.attempts,
      error: chunk.error,
      preview: chunk.text.slice(0, 90),
      languages: Array.from(new Set(chunk.segments.map((segment) => segment.lang))),
    })),
    appliedPronunciation: job.appliedPronunciation,
  };
}

function ownedJob(req: AuthedRequest): Job | undefined {
  const job = db.jobs.find((item) => item.id === req.params.id);
  if (!job || job.userId !== req.user!.id) return undefined;
  return job;
}

router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid generation request.', details: parsed.error.issues.slice(0, 5) });
    return;
  }
  const { title, projectId, folderId, usePronunciation } = parsed.data;
  const parts = (parsed.data.parts ?? []).filter((part) => part.text.trim().length > 0);
  const text = parts.length
    ? parts.map((part) => part.text.trim()).join('\n\n')
    : (parsed.data.text ?? '');
  let settings = parsed.data.settings as VoiceSettings;
  if (parts.length) {
    const languageVoices: Record<string, string> = { ...settings.languageVoices };
    for (const part of parts) {
      if (part.voiceId) languageVoices[part.lang] = part.voiceId;
    }
    settings = {
      ...settings,
      languageVoices,
      primaryVoiceId: settings.primaryVoiceId || parts[0].voiceId || '',
      forceLanguageVoices: true,
    };
  }

  const plain = stripControlTokens(text);
  if (!plain.trim()) {
    res.status(400).json({ error: 'Enter some text to convert into speech.' });
    return;
  }

  const quota = quotaFor(req.user!);
  const quotaCheck = checkGenerationQuota(req.user!, plain.length);
  if (!quotaCheck.ok) {
    res.status(403).json({ error: quotaCheck.message, code: quotaCheck.code, quota });
    return;
  }

  const provider = activeProvider();
  let voices;
  try {
    voices = await listVoices();
  } catch (error) {
    res.status(502).json({
      error: `The speech provider “${provider.label}” could not be reached: ${(error as Error).message}`,
      code: 'provider_unavailable',
    });
    return;
  }
  if (!voices.length) {
    res.status(503).json({
      error: `No voices are available from “${provider.label}”. Configure a speech provider in Settings → Environment variables.`,
      code: 'no_voices',
    });
    return;
  }

  // Pronunciation dictionary is applied to the synthesis copy only.
  const entries = usePronunciation
    ? db.pronunciations
        .filter((entry) => entry.userId === req.user!.id)
        .map((entry) => ({ written: entry.written, spoken: entry.spoken, caseSensitive: entry.caseSensitive }))
    : [];
  const pronunciation = applyPronunciation(text, entries);
  const adjustedText = pronunciation.text;

  const detection = detectLanguages(adjustedText);
  const missing = detection.languages.filter(
    (lang) => !voices.some((voice) => voice.languages.includes(lang)),
  );
  if (missing.length) {
    const names = missing.map((lang) => lang.toUpperCase()).join(', ');
    res.status(400).json({
      error: `The active provider “${provider.label}” has no voice for ${names}. Add GOOGLE_TTS_API_KEY (neural Telugu/English voices) in Settings → Environment variables, or remove that language from the text.`,
      code: 'language_unsupported',
      missing,
      provider: provider.id,
    });
    return;
  }

  // Chunk size: bigger chunks mean fewer requests and faster long-form jobs.
  const maxChars = Math.max(400, Math.min(provider.maxCharsPerRequest, quota.charsPerGeneration, 3000));
  const segments = segmentText(adjustedText);
  const chunks = chunkSegments(segments, maxChars);
  if (!chunks.length) {
    res.status(400).json({ error: 'Nothing speakable was found in this text.' });
    return;
  }

  // Project handling: reuse an existing owned project or create one.
  let project: Project | undefined;
  if (projectId) {
    project = db.projects.find((item) => item.id === projectId && item.userId === req.user!.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    project.text = text;
    project.settings = settings;
    project.updatedAt = new Date().toISOString();
    if (title?.trim()) project.title = title.trim().slice(0, 160);
  } else {
    const projectQuota = checkProjectQuota(req.user!);
    if (!projectQuota.ok) {
      res.status(403).json({ error: projectQuota.message, code: projectQuota.code });
      return;
    }
    const now = new Date().toISOString();
    project = {
      id: newId('prj'),
      userId: req.user!.id,
      folderId: folderId ?? null,
      title: (title?.trim() || plain.trim().split('\n')[0].slice(0, 70) || 'Untitled project').slice(0, 160),
      text,
      favorite: false,
      settings,
      createdAt: now,
      updatedAt: now,
    };
    db.projects.push(project);
  }

  const primaryVoice =
    voices.find((voice) => voice.id === settings.primaryVoiceId) ??
    voices.find((voice) => voice.languages.includes(detection.dominant ?? 'en')) ??
    voices[0];
  const perLanguage = Object.entries(settings.languageVoices)
    .map(([lang, voiceId]) => {
      const voice = voices.find((item) => item.id === voiceId);
      return voice ? `${lang.toUpperCase()}: ${voice.displayName}` : null;
    })
    .filter(Boolean) as string[];
  const voiceLabel = [`${primaryVoice.displayName} (${provider.label})`, ...perLanguage].join(' · ');

  const jobChunks: JobChunk[] = chunks.map((chunk) => ({
    index: chunk.index,
    text: chunk.text,
    chars: chunk.chars,
    status: 'pending',
    attempts: 0,
    sentenceFinal: chunk.sentenceFinal,
    segments: chunk.segments.map((segment) => ({
      text: segment.text,
      lang: segment.lang,
      pauseAfterMs: segment.pauseAfterMs,
      emphasis: segment.emphasis,
    })),
  }));

  const job: Job = {
    id: newId('job'),
    projectId: project.id,
    userId: req.user!.id,
    title: project.title,
    status: 'queued',
    progress: 0,
    totalChunks: jobChunks.length,
    completedChunks: 0,
    chunks: jobChunks,
    providerId: provider.id,
    providerLabel: provider.label,
    voiceLabel,
    settings,
    characters: plain.length,
    adjustedText,
    appliedPronunciation: pronunciation.applied,
    warnings: [],
    createdAt: new Date().toISOString(),
  };

  db.jobs.push(job);
  persist();
  startJob(job.id);

  res.status(202).json({
    job: present(job),
    projectId: project.id,
    stats: textStats(text),
    quota: quotaFor(req.user!),
    providerNote:
      provider.requiresKey && !provider.isConfigured()
        ? 'Using the free preview engine. Add a neural provider key for studio-quality voices.'
        : undefined,
  });
});

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const jobs = db.jobs
    .filter((job) => job.userId === req.user!.id)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map(present);
  res.json({ jobs });
});

router.get('/:id', requireAuth, (req: AuthedRequest, res) => {
  const job = ownedJob(req);
  if (!job) {
    res.status(404).json({ error: 'Generation job not found.' });
    return;
  }
  res.json({ job: present(job) });
});

router.post('/:id/retry', requireAuth, (req: AuthedRequest, res) => {
  const job = ownedJob(req);
  if (!job) {
    res.status(404).json({ error: 'Generation job not found.' });
    return;
  }
  if (job.status === 'running') {
    res.status(409).json({ error: 'This generation is still running.' });
    return;
  }
  const updated = retryFailedChunks(job.id);
  if (!updated) {
    res.status(404).json({ error: 'Generation job not found.' });
    return;
  }
  res.json({ job: present(updated) });
});

router.post('/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const job = ownedJob(req);
  if (!job) {
    res.status(404).json({ error: 'Generation job not found.' });
    return;
  }
  if (job.status === 'completed') {
    res.status(409).json({ error: 'This generation already finished.' });
    return;
  }
  job.status = 'cancelled';
  job.error = job.error ?? 'Cancelled by you.';
  job.finishedAt = new Date().toISOString();
  persist();
  res.json({ job: present(job) });
});

export default router;
