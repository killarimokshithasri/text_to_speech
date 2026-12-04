import fs from 'node:fs';
import path from 'node:path';
import { env } from '../env';
import type { GeneratedAudio } from '../types';

/** Resolve a stored relative audio path inside DATA_DIR (never escapes it). */
export function resolveAudioPath(relativePath: string): string | null {
  const absolute = path.resolve(env.dataDir, relativePath);
  const root = path.resolve(env.dataDir);
  if (!absolute.startsWith(root + path.sep)) return null;
  return fs.existsSync(absolute) ? absolute : null;
}

export function deleteAudioFiles(audio: GeneratedAudio): void {
  const dir = path.join(env.audioDir, audio.userId, audio.id);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

export function safeFilename(title: string, format: string): string {
  const base =
    title
      .normalize('NFKC')
      .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 70) || 'voice-master-ai';
  return `${base}.${format}`;
}

export const AUDIO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
};
