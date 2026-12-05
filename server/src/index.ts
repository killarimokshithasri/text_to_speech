import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { attachUser, hashPassword, verifyPassword } from './auth';
import { db, findUserByEmail, findUserByLogin, newId, persist } from './db';
import { env } from './env';
import adminRoutes from './routes/admin';
import audioRoutes from './routes/audio';
import authRoutes from './routes/auth';
import jobRoutes from './routes/jobs';
import meRoutes from './routes/me';
import pronunciationRoutes from './routes/pronunciations';
import projectRoutes from './routes/projects';
import toolsRoutes from './routes/tools';
import voiceRoutes from './routes/voices';
import { activeProvider } from './speech';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'microphone=(), camera=(), geolocation=()');
  next();
});

const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 240,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down for a moment.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in a few minutes.' },
});

const generationLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'You are generating very quickly. Wait a few seconds and try again.' },
});

app.use('/api', apiLimiter, attachUser);

function commandAvailable(command: string): boolean {
  try {
    const result = spawnSync(command, ['-version'], { stdio: 'ignore' });
    return result.status === 0;
  } catch {
    return false;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: activeProvider().id,
    providerLabel: activeProvider().label,
    ffmpeg: commandAvailable(env.ffmpegPath),
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/voices', voiceRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/jobs', generationLimiter, jobRoutes);
app.use('/api/audio', audioRoutes);
app.use('/api/pronunciations', pronunciationRoutes);
app.use('/api/ai', toolsRoutes);
app.use('/api/me', meRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Unknown API endpoint.' });
});

const clientDist = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[api] unhandled error', error);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

async function seedAdmin(): Promise<void> {
  const username = env.adminUsername;
  const email = env.adminEmail || `${username}@voice-master.local`;
  const existing = findUserByLogin(username) || findUserByEmail(email);

  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }
    if (!existing.username) {
      existing.username = username;
      changed = true;
    }
    if (!existing.name) {
      existing.name = env.adminName;
      changed = true;
    }
    // An explicit ADMIN_PASSWORD saved in Settings always wins over the stored hash.
    if (
      process.env.ADMIN_PASSWORD &&
      !(existing.passwordHash && (await verifyPassword(env.adminPassword, existing.passwordHash)))
    ) {
      existing.passwordHash = await hashPassword(env.adminPassword);
      changed = true;
    }
    if (changed) persist();
    return;
  }

  db.users.push({
    id: newId('usr'),
    email,
    username,
    name: env.adminName,
    passwordHash: await hashPassword(env.adminPassword),
    role: 'admin',
    plan: 'premium',
    authProvider: 'password',
    createdAt: new Date().toISOString(),
    avatarColor: '#7a4dff',
  });
  persist();
  console.log(`[seed] administrator "${username}" ready`);
}

const port = Number(process.env.PORT || 3000);

seedAdmin()
  .catch((error) => console.error('[seed] failed', error))
  .finally(() => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`VOICE MASTER AI listening on http://0.0.0.0:${port}`);
      console.log(`Speech provider: ${activeProvider().label} (${activeProvider().id})`);
    });
  });

export default app;
