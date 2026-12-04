import { Router, type Response } from 'express';
import { requireAuth, type AuthedRequest } from '../auth';
import { db, persist } from '../db';
import { AUDIO_MIME, deleteAudioFiles, resolveAudioPath, safeFilename } from '../audio/files';
import type { AudioFormat, GeneratedAudio } from '../types';

const router = Router();
const FORMATS: AudioFormat[] = ['mp3', 'wav', 'm4a'];

function owned(req: AuthedRequest): GeneratedAudio | undefined {
  const audio = db.audio.find((item) => item.id === req.params.id);
  if (!audio || audio.userId !== req.user!.id) return undefined;
  return audio;
}

function present(audio: GeneratedAudio) {
  return {
    id: audio.id,
    projectId: audio.projectId,
    title: audio.title,
    durationSec: audio.durationSec,
    characters: audio.characters,
    voiceLabel: audio.voiceLabel,
    providerId: audio.providerId,
    sampleRate: audio.sampleRate,
    sizeBytes: audio.sizeBytes,
    createdAt: audio.createdAt,
    formats: Object.keys(audio.files),
    urls: Object.fromEntries(
      Object.keys(audio.files).map((format) => [
        format,
        {
          stream: `/api/audio/${audio.id}/file/${format}`,
          download: `/api/audio/${audio.id}/download/${format}`,
        },
      ]),
    ),
  };
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const items = db.audio
    .filter((audio) => audio.userId === req.user!.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(present);
  res.json({ audio: items });
});

router.get('/:id', requireAuth, (req: AuthedRequest, res) => {
  const audio = owned(req);
  if (!audio) {
    res.status(404).json({ error: 'Audio not found.' });
    return;
  }
  res.json({ audio: present(audio) });
});

function serveAudio(mode: 'file' | 'download') {
  return (req: AuthedRequest, res: Response) => {
  const audio = owned(req);
  if (!audio) {
    res.status(404).json({ error: 'Audio not found.' });
    return;
  }
  const format = req.params.format as AudioFormat;
  if (!FORMATS.includes(format)) {
    res.status(400).json({ error: 'Unsupported audio format.' });
    return;
  }
  const relative = audio.files[format];
  if (!relative) {
    res.status(404).json({ error: `This recording has no ${format.toUpperCase()} file.` });
    return;
  }
  const absolute = resolveAudioPath(relative);
  if (!absolute) {
    res.status(410).json({ error: 'The audio file is no longer available on disk.' });
    return;
  }

  res.setHeader('Content-Type', AUDIO_MIME[format] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (mode === 'download') {
    const filename = safeFilename(audio.title, format);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  } else {
    res.setHeader('Content-Disposition', 'inline');
  }
  res.sendFile(absolute);
  };
}

// Express 5 (path-to-regexp v8) no longer accepts `(a|b)` groups in paths, so the
// two access modes are registered explicitly instead of as one optional segment.
router.get('/:id/file/:format', requireAuth, serveAudio('file'));
router.get('/:id/download/:format', requireAuth, serveAudio('download'));

router.delete('/:id', requireAuth, (req: AuthedRequest, res) => {
  const audio = owned(req);
  if (!audio) {
    res.status(404).json({ error: 'Audio not found.' });
    return;
  }
  deleteAudioFiles(audio);
  db.audio = db.audio.filter((item) => item.id !== audio.id);
  const project = db.projects.find((item) => item.id === audio.projectId);
  if (project && project.lastAudioId === audio.id) project.lastAudioId = undefined;
  persist();
  res.json({ ok: true });
});

export default router;
