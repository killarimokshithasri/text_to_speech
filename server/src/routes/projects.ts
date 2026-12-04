import { Router } from 'express';
import { detectLanguages, stripControlTokens, textStats } from '../../../shared/language';
import { requireAuth, type AuthedRequest } from '../auth';
import { db, newId, persist } from '../db';
import { checkProjectQuota } from '../quota';
import type { Folder, Project, VoiceSettings } from '../types';

const router = Router();

export function defaultSettings(primaryVoiceId: string): VoiceSettings {
  return {
    primaryVoiceId,
    languageVoices: {},
    speed: 1,
    pitch: 'normal',
    volume: 1,
    pause: 'normal',
    style: 'natural',
    normalize: true,
  };
}

export function projectSummary(project: Project) {
  const audio = project.lastAudioId ? db.audio.find((item) => item.id === project.lastAudioId) : undefined;
  const stats = textStats(project.text);
  return {
    id: project.id,
    title: project.title,
    folderId: project.folderId,
    favorite: project.favorite,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    characters: stats.characters,
    words: stats.words,
    languages: detectLanguages(project.text).languages,
    voiceLabel: audio?.voiceLabel ?? null,
    audio: audio
      ? {
          id: audio.id,
          durationSec: audio.durationSec,
          createdAt: audio.createdAt,
          formats: Object.keys(audio.files),
        }
      : null,
    preview: stripControlTokens(project.text).slice(0, 160),
  };
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const projects = db.projects
    .filter((project) => project.userId === req.user!.id)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt));
  const folders = db.folders.filter((folder) => folder.userId === req.user!.id);
  res.json({ projects: projects.map(projectSummary), folders });
});

router.post('/', requireAuth, (req: AuthedRequest, res) => {
  const { title, text, settings, folderId } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'Enter some text for the project.' });
    return;
  }
  const quota = checkProjectQuota(req.user!);
  if (!quota.ok) {
    res.status(403).json({ error: quota.message, code: quota.code });
    return;
  }
  const now = new Date().toISOString();
  const project: Project = {
    id: newId('prj'),
    userId: req.user!.id,
    folderId: typeof folderId === 'string' ? folderId : null,
    title: (typeof title === 'string' && title.trim() ? title.trim() : 'Untitled project').slice(0, 160),
    text,
    favorite: false,
    settings: (settings as VoiceSettings) ?? defaultSettings(''),
    createdAt: now,
    updatedAt: now,
  };
  db.projects.push(project);
  persist();
  res.status(201).json({ project: projectSummary(project) });
});

function owned(req: AuthedRequest): Project | undefined {
  const project = db.projects.find((item) => item.id === req.params.id);
  if (!project || project.userId !== req.user!.id) return undefined;
  return project;
}

router.get('/:id', requireAuth, (req: AuthedRequest, res) => {
  const project = owned(req);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const audios = db.audio
    .filter((audio) => audio.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((audio) => ({
      id: audio.id,
      title: audio.title,
      durationSec: audio.durationSec,
      characters: audio.characters,
      voiceLabel: audio.voiceLabel,
      providerId: audio.providerId,
      createdAt: audio.createdAt,
      formats: Object.keys(audio.files),
      sampleRate: audio.sampleRate,
    }));
  const jobs = db.jobs
    .filter((job) => job.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map((job) => ({
      id: job.id,
      status: job.status,
      progress: job.progress,
      totalChunks: job.totalChunks,
      completedChunks: job.completedChunks,
      error: job.error,
      createdAt: job.createdAt,
      providerLabel: job.providerLabel,
      characters: job.characters,
    }));
  res.json({ project: { ...project, stats: textStats(project.text) }, audios, jobs });
});

router.patch('/:id', requireAuth, (req: AuthedRequest, res) => {
  const project = owned(req);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const { title, text, folderId, favorite, settings } = req.body ?? {};
  if (typeof title === 'string' && title.trim()) project.title = title.trim().slice(0, 160);
  if (typeof text === 'string') project.text = text;
  if (folderId === null || typeof folderId === 'string') project.folderId = folderId;
  if (typeof favorite === 'boolean') project.favorite = favorite;
  if (settings && typeof settings === 'object') project.settings = settings as VoiceSettings;
  project.updatedAt = new Date().toISOString();
  persist();
  res.json({ project: projectSummary(project) });
});

router.delete('/:id', requireAuth, (req: AuthedRequest, res) => {
  const project = owned(req);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const audios = db.audio.filter((audio) => audio.projectId === project.id);
  for (const audio of audios) {
    const { deleteAudioFiles } = require('../audio/files') as typeof import('../audio/files');
    deleteAudioFiles(audio);
  }
  db.audio = db.audio.filter((audio) => audio.projectId !== project.id);
  db.jobs = db.jobs.filter((job) => job.projectId !== project.id);
  db.projects = db.projects.filter((item) => item.id !== project.id);
  persist();
  res.json({ ok: true });
});

// ---- folders ----

router.get('/folders/list', requireAuth, (req: AuthedRequest, res) => {
  res.json({ folders: db.folders.filter((folder) => folder.userId === req.user!.id) });
});

router.post('/folders', requireAuth, (req: AuthedRequest, res) => {
  const { name } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Folder name is required.' });
    return;
  }
  const folder: Folder = {
    id: newId('fld'),
    userId: req.user!.id,
    name: name.trim().slice(0, 60),
    createdAt: new Date().toISOString(),
  };
  db.folders.push(folder);
  persist();
  res.status(201).json({ folder });
});

router.delete('/folders/:id', requireAuth, (req: AuthedRequest, res) => {
  const folder = db.folders.find((item) => item.id === req.params.id && item.userId === req.user!.id);
  if (!folder) {
    res.status(404).json({ error: 'Folder not found.' });
    return;
  }
  for (const project of db.projects) {
    if (project.folderId === folder.id) project.folderId = null;
  }
  db.folders = db.folders.filter((item) => item.id !== folder.id);
  persist();
  res.json({ ok: true });
});

export default router;
