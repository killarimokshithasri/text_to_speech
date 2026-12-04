import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../env';

export const SAMPLE_RATE = 48000;

export function runFfmpeg(args: string[], label = 'ffmpeg'): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(env.ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 20_000) stderr = stderr.slice(-20_000);
    });
    child.on('error', (error) => reject(new Error(`${label} could not start: ${error.message}`)));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} failed (exit ${code}): ${stderr.slice(-800)}`));
    });
  });
}

export async function probeDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(env.ffprobePath, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      filePath,
    ]);
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
    child.on('error', reject);
    child.on('close', () => {
      const value = Number.parseFloat(out.trim());
      if (Number.isFinite(value)) resolve(value);
      else reject(new Error(`Could not read duration of ${path.basename(filePath)}: ${err.slice(0, 200)}`));
    });
  });
}

/** Mean loudness in dBFS via ffmpeg volumedetect. */
export async function measureMeanVolume(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(env.ffmpegPath, ['-hide_banner', '-i', filePath, '-af', 'volumedetect', '-f', 'null', '-']);
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
    child.on('error', () => resolve(null));
    child.on('close', () => {
      const match = err.match(/mean_volume:\s*(-?\d+(?:\.\d+)?) dB/);
      resolve(match ? Number.parseFloat(match[1]) : null);
    });
  });
}

export interface ClipOptions {
  speed?: number;
  pitchSemitones?: number;
  gainDb?: number;
}

/**
 * Converts a provider clip into a mono 48 kHz WAV, trims edge silence, applies
 * the residual speed/pitch the provider could not do itself and levels it.
 */
export async function processClip(input: string, output: string, options: ClipOptions = {}): Promise<void> {
  const { speed = 1, pitchSemitones = 0, gainDb = 0 } = options;
  const filters: string[] = [
    'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05',
    'areverse',
    'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05',
    'areverse',
  ];

  if (Math.abs(pitchSemitones) > 0.05) {
    const factor = Math.pow(2, pitchSemitones / 12);
    const shiftedRate = Math.round(SAMPLE_RATE * factor);
    filters.push(`asetrate=${shiftedRate}`, `aresample=${SAMPLE_RATE}`, `atempo=${(1 / factor).toFixed(6)}`);
  }

  let remaining = Math.min(4, Math.max(0.25, speed));
  while (remaining > 2.0001 || remaining < 0.5001) {
    const step = remaining > 2 ? 2 : 0.5;
    filters.push(`atempo=${step}`);
    remaining /= step;
  }
  if (Math.abs(remaining - 1) > 0.001) filters.push(`atempo=${remaining.toFixed(6)}`);

  filters.push(`volume=${gainDb.toFixed(2)}dB`);
  filters.push(`aresample=${SAMPLE_RATE}`, 'aformat=sample_fmts=s16:channel_layouts=mono');

  await runFfmpeg(
    [
      '-hide_banner',
      '-y',
      '-i',
      input,
      '-af',
      filters.join(','),
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      output,
    ],
    'clip processing',
  );
}

export async function makeSilence(output: string, ms: number): Promise<void> {
  const duration = Math.max(0.02, ms / 1000);
  await runFfmpeg(
    [
      '-hide_banner',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `anullsrc=r=${SAMPLE_RATE}:cl=mono`,
      '-t',
      duration.toFixed(3),
      '-c:a',
      'pcm_s16le',
      output,
    ],
    'silence generation',
  );
}

/** Stream-copy concatenation of identically formatted WAV clips. */
export async function concatWavs(files: string[], output: string, workDir: string): Promise<void> {
  if (files.length === 0) throw new Error('Nothing to concatenate');
  if (files.length === 1) {
    fs.copyFileSync(files[0], output);
    return;
  }
  const listPath = path.join(workDir, `concat-${Math.random().toString(36).slice(2)}.txt`);
  fs.writeFileSync(listPath, files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join('\n'), 'utf8');
  try {
    await runFfmpeg(
      ['-hide_banner', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', output],
      'audio stitching',
    );
  } finally {
    fs.rmSync(listPath, { force: true });
  }
}

export interface MasterOptions {
  normalize: boolean;
  bitrateKbps: number;
  sampleRate: number;
}

export interface MasterResult {
  wavPath: string;
  mp3Path: string;
  m4aPath: string;
  durationSec: number;
  sizeBytes: number;
}

/** Final master: optional EBU R128 loudness normalisation, then MP3/WAV/M4A. */
export async function masterAudio(input: string, outDir: string, options: MasterOptions): Promise<MasterResult> {
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, 'audio');
  const wavPath = `${base}.wav`;
  const mp3Path = `${base}.mp3`;
  const m4aPath = `${base}.m4a`;
  const targetRate = options.sampleRate;

  const masterFilter = options.normalize
    ? `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=${targetRate},aformat=sample_fmts=s16:channel_layouts=mono`
    : `aresample=${targetRate},aformat=sample_fmts=s16:channel_layouts=mono`;

  await runFfmpeg(
    ['-hide_banner', '-y', '-i', input, '-af', masterFilter, '-ar', String(targetRate), '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
    'mastering (wav)',
  );

  await runFfmpeg(
    [
      '-hide_banner',
      '-y',
      '-i',
      wavPath,
      '-c:a',
      'libmp3lame',
      '-b:a',
      `${options.bitrateKbps}k`,
      '-ar',
      String(targetRate),
      '-ac',
      '1',
      '-id3v2_version',
      '3',
      mp3Path,
    ],
    'encoding (mp3)',
  );

  await runFfmpeg(
    ['-hide_banner', '-y', '-i', wavPath, '-c:a', 'aac', '-b:a', `${options.bitrateKbps}k`, '-ar', String(targetRate), '-ac', '1', '-movflags', '+faststart', m4aPath],
    'encoding (m4a)',
  );

  const durationSec = await probeDuration(wavPath);
  const sizeBytes = fs.statSync(wavPath).size;
  return { wavPath, mp3Path, m4aPath, durationSec, sizeBytes };
}
