import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../auth';
import { db, newId, persist } from '../db';
import type { Pronunciation } from '../types';

const router = Router();
router.use(requireAuth);

router.get('/', (req: AuthedRequest, res) => {
  const entries = db.pronunciations
    .filter((entry) => entry.userId === req.user!.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ entries });
});

router.post('/', (req: AuthedRequest, res) => {
  const { written, spoken, caseSensitive } = req.body ?? {};
  if (typeof written !== 'string' || !written.trim()) {
    res.status(400).json({ error: 'The word or phrase to correct is required.' });
    return;
  }
  if (typeof spoken !== 'string' || !spoken.trim()) {
    res.status(400).json({ error: 'Enter how it should be pronounced.' });
    return;
  }
  const entry: Pronunciation = {
    id: newId('prn'),
    userId: req.user!.id,
    written: written.trim().slice(0, 120),
    spoken: spoken.trim().slice(0, 240),
    caseSensitive: Boolean(caseSensitive),
    createdAt: new Date().toISOString(),
  };
  db.pronunciations.push(entry);
  persist();
  res.status(201).json({ entry });
});

router.patch('/:id', (req: AuthedRequest, res) => {
  const entry = db.pronunciations.find((item) => item.id === req.params.id && item.userId === req.user!.id);
  if (!entry) {
    res.status(404).json({ error: 'Pronunciation entry not found.' });
    return;
  }
  if (typeof req.body?.written === 'string' && req.body.written.trim()) entry.written = req.body.written.trim().slice(0, 120);
  if (typeof req.body?.spoken === 'string' && req.body.spoken.trim()) entry.spoken = req.body.spoken.trim().slice(0, 240);
  if (typeof req.body?.caseSensitive === 'boolean') entry.caseSensitive = req.body.caseSensitive;
  persist();
  res.json({ entry });
});

router.delete('/:id', (req: AuthedRequest, res) => {
  const before = db.pronunciations.length;
  db.pronunciations = db.pronunciations.filter(
    (item) => !(item.id === req.params.id && item.userId === req.user!.id),
  );
  if (db.pronunciations.length === before) {
    res.status(404).json({ error: 'Pronunciation entry not found.' });
    return;
  }
  persist();
  res.json({ ok: true });
});

export default router;
