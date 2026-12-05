import { Router } from 'express';
import crypto from 'node:crypto';
import { LANGUAGES, LANGUAGE_ORDER, type LangCode } from '../../../shared/language';
import { requireAdmin, type AuthedRequest } from '../auth';
import { db, findUserByEmail, newId, persist, publicUser } from '../db';
import { providerStatuses } from '../speech';
import { aiConfigured, aiModel } from '../ai';
import type { Announcement } from '../types';

const router = Router();
router.use(requireAdmin);

router.get('/overview', (_req, res) => {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const series: Array<{ date: string; characters: number; generations: number }> = [];
  for (let i = 13; i >= 0; i -= 1) {
    const start = new Date(now - i * dayMs);
    const key = start.toISOString().slice(0, 10);
    const records = db.usage.filter((record) => record.kind === 'tts' && record.createdAt.slice(0, 10) === key);
    series.push({
      date: key,
      characters: records.reduce((sum, record) => sum + record.characters, 0),
      generations: records.length,
    });
  }

  const failedJobs = db.jobs.filter((job) => job.status === 'failed');
  res.json({
    totals: {
      users: db.users.length,
      guests: db.users.filter((user) => user.authProvider === 'guest').length,
      premium: db.users.filter((user) => user.plan === 'premium').length,
      projects: db.projects.length,
      audio: db.audio.length,
      jobs: db.jobs.length,
      failedJobs: failedJobs.length,
      charactersAllTime: db.usage.filter((r) => r.kind === 'tts').reduce((sum, r) => sum + r.characters, 0),
      audioMinutes: Number((db.audio.reduce((sum, audio) => sum + audio.durationSec, 0) / 60).toFixed(1)),
      storageBytes: db.audio.reduce((sum, audio) => sum + audio.sizeBytes, 0),
    },
    series,
    providers: providerStatuses(),
    ai: { configured: aiConfigured(), model: aiConfigured() ? aiModel() : null },
    recentFailures: failedJobs
      .slice(-8)
      .reverse()
      .map((job) => ({
        id: job.id,
        title: job.title,
        error: job.error,
        createdAt: job.createdAt,
        providerLabel: job.providerLabel,
      })),
    settings: db.settings,
  });
});

router.get('/users', (_req, res) => {
  const users = db.users
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((user) => ({
      ...publicUser(user),
      projects: db.projects.filter((project) => project.userId === user.id).length,
      audio: db.audio.filter((audio) => audio.userId === user.id).length,
      charactersUsed: db.usage
        .filter((record) => record.userId === user.id && record.kind === 'tts')
        .reduce((sum, record) => sum + record.characters, 0),
    }));
  res.json({ users });
});

router.patch('/users/:id', (req: AuthedRequest, res) => {
  const user = db.users.find((item) => item.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const { plan, role } = req.body ?? {};
  if (role && user.id === req.user!.id && role !== 'admin') {
    res.status(400).json({ error: 'You cannot remove the administrator role from your own account.' });
    return;
  }
  if (plan === 'free' || plan === 'premium') user.plan = plan;
  if (role === 'user' || role === 'admin') user.role = role;
  persist();
  res.json({ user: publicUser(user) });
});

router.delete('/users/:id', (req: AuthedRequest, res) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own admin account.' });
    return;
  }
  const user = db.users.find((item) => item.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  db.users = db.users.filter((item) => item.id !== user.id);
  db.projects = db.projects.filter((project) => project.userId !== user.id);
  db.jobs = db.jobs.filter((job) => job.userId !== user.id);
  db.audio = db.audio.filter((audio) => audio.userId !== user.id);
  db.folders = db.folders.filter((folder) => folder.userId !== user.id);
  db.pronunciations = db.pronunciations.filter((entry) => entry.userId !== user.id);
  persist();
  res.json({ ok: true });
});

router.get('/jobs', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const jobs = db.jobs
    .filter((job) => (status ? job.status === status : true))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100)
    .map((job) => ({
      id: job.id,
      title: job.title,
      status: job.status,
      progress: job.progress,
      characters: job.characters,
      providerLabel: job.providerLabel,
      voiceLabel: job.voiceLabel,
      error: job.error,
      totalChunks: job.totalChunks,
      completedChunks: job.completedChunks,
      createdAt: job.createdAt,
      userId: job.userId,
      userEmail: db.users.find((user) => user.id === job.userId)?.email ?? 'deleted user',
    }));
  res.json({ jobs });
});

router.get('/settings', (_req, res) => {
  res.json({
    settings: db.settings,
    languages: LANGUAGE_ORDER.map((code) => LANGUAGES[code]),
  });
});

router.patch('/settings', (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const numericKeys: Array<keyof typeof db.settings> = [
    'freeCharsPerGeneration',
    'freeDailyChars',
    'freeDailyGenerations',
    'premiumCharsPerGeneration',
    'premiumDailyChars',
    'premiumDailyGenerations',
    'guestCharsPerGeneration',
    'guestDailyChars',
    'guestDailyGenerations',
  ];
  for (const key of numericKeys) {
    const value = body[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      (db.settings[key] as number) = Math.floor(value);
    }
  }
  if (typeof body.guestEnabled === 'boolean') db.settings.guestEnabled = body.guestEnabled;
  if (typeof body.announcementsEnabled === 'boolean') db.settings.announcementsEnabled = body.announcementsEnabled;
  if (Array.isArray(body.enabledLanguages)) {
    const valid = body.enabledLanguages.filter((code: unknown): code is LangCode =>
      typeof code === 'string' && (LANGUAGE_ORDER as string[]).includes(code),
    );
    if (valid.length) db.settings.enabledLanguages = valid;
  }
  persist();
  res.json({ settings: db.settings });
});

router.get('/announcements', (_req, res) => {
  res.json({ announcements: db.announcements.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

router.post('/announcements', (req: AuthedRequest, res) => {
  const { title, body } = req.body ?? {};
  if (typeof title !== 'string' || !title.trim()) {
    res.status(400).json({ error: 'Announcement title is required.' });
    return;
  }
  const announcement: Announcement = {
    id: newId('ann'),
    title: title.trim().slice(0, 120),
    body: typeof body === 'string' ? body.slice(0, 1000) : '',
    active: true,
    createdAt: new Date().toISOString(),
  };
  db.announcements.push(announcement);
  persist();
  res.status(201).json({ announcement });
});

router.patch('/announcements/:id', (req: AuthedRequest, res) => {
  const announcement = db.announcements.find((item) => item.id === req.params.id);
  if (!announcement) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }
  if (typeof req.body?.active === 'boolean') announcement.active = req.body.active;
  if (typeof req.body?.title === 'string' && req.body.title.trim()) announcement.title = req.body.title.trim();
  if (typeof req.body?.body === 'string') announcement.body = req.body.body;
  persist();
  res.json({ announcement });
});

router.delete('/announcements/:id', (req: AuthedRequest, res) => {
  db.announcements = db.announcements.filter((item) => item.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

/** Password-reset queue. Email delivery is not configured, so the admin issues
 * the link and shares it through whatever channel they use. */
router.get('/password-resets', (_req, res) => {
  const requests = db.passwordResets
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map((request) => ({
      ...request,
      userName: db.users.find((user) => user.id === request.userId)?.name ?? 'Unknown',
    }));
  res.json({ requests });
});

router.post('/password-resets', (req: AuthedRequest, res) => {
  const { email } = req.body ?? {};
  const user = typeof email === 'string' ? findUserByEmail(email) : undefined;
  if (!user) {
    res.status(404).json({ error: 'No account with that email.' });
    return;
  }
  const token = crypto.randomBytes(24).toString('base64url');
  db.passwordResets.push({
    id: newId('rst'),
    userId: user.id,
    email: user.email,
    token,
    createdAt: new Date().toISOString(),
  });
  persist();
  res.status(201).json({ token, path: `/reset?token=${token}`, email: user.email });
});

export default router;
