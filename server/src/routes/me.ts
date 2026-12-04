import { Router } from 'express';
import { hashPassword, requireAuth, verifyPassword, type AuthedRequest } from '../auth';
import { db, persist, publicUser } from '../db';
import { quotaFor } from '../quota';
import { activeProvider } from '../speech';

const router = Router();

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const announcements = db.settings.announcementsEnabled
    ? db.announcements
        .filter((item) => item.active)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 3)
    : [];
  res.json({
    user: publicUser(user),
    quota: quotaFor(user),
    provider: { id: activeProvider().id, label: activeProvider().label },
    announcements,
  });
});

router.patch('/', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const { name } = req.body ?? {};
  if (typeof name === 'string' && name.trim()) user.name = name.trim().slice(0, 80);
  persist();
  res.json({ user: publicUser(user) });
});

router.post('/password', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'Choose a password with at least 8 characters.' });
    return;
  }
  if (user.authProvider === 'password') {
    if (typeof currentPassword !== 'string' || !(await verifyPassword(currentPassword, user.passwordHash))) {
      res.status(400).json({ error: 'Your current password is not correct.' });
      return;
    }
  }
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  persist();
  res.json({ ok: true });
});

router.get('/usage', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const records = db.usage
    .filter((record) => record.userId === user.id)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  const totals = db.usage
    .filter((record) => record.userId === user.id)
    .reduce(
      (acc, record) => {
        if (record.kind === 'tts') {
          acc.tts += record.characters;
          acc.generations += 1;
        }
        if (record.kind === 'ai') acc.ai += 1;
        return acc;
      },
      { tts: 0, generations: 0, ai: 0 },
    );
  const audioMinutes = Number(
    (
      db.audio
        .filter((audio) => audio.userId === user.id)
        .reduce((sum, audio) => sum + audio.durationSec, 0) / 60
    ).toFixed(1),
  );
  res.json({ quota: quotaFor(user), totals: { ...totals, audioMinutes }, records });
});

export default router;
