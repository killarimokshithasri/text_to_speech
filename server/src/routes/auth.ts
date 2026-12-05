import crypto from 'node:crypto';
import { Router } from 'express';
import {
  attachUser,
  clearAuthCookie,
  hashPassword,
  requireAuth,
  setAuthCookie,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from '../auth';
import { db, findUserByEmail, findUserById, findUserByLogin, newId, persist, publicUser } from '../db';
import { env, googleOAuthConfigured } from '../env';
import type { User } from '../types';
import { quotaFor } from '../quota';

const router = Router();
const COLORS = ['#7a4dff', '#06b6d4', '#f472b6', '#f59e0b', '#22c55e', '#6366f1'];

function pickColor(seed: string): string {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) % 997;
  return COLORS[hash % COLORS.length];
}

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
  authProvider: User['authProvider'];
  role?: User['role'];
}): User {
  const user: User = {
    id: newId('usr'),
    email: input.email.trim().toLowerCase(),
    name: input.name.trim() || input.email.split('@')[0],
    passwordHash: input.passwordHash,
    role: input.role ?? 'user',
    plan: 'free',
    authProvider: input.authProvider,
    createdAt: new Date().toISOString(),
    avatarColor: pickColor(input.email),
  };
  db.users.push(user);
  persist();
  return user;
}

router.post('/register', async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!validEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (findUserByEmail(email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }
  const user = createUser({
    email,
    name: typeof name === 'string' ? name : '',
    passwordHash: await hashPassword(password),
    authProvider: 'password',
  });
  setAuthCookie(res, signToken(user));
  res.status(201).json({ user: publicUser(user), quota: quotaFor(user) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email (or username) and password are required.' });
    return;
  }
  // Accepts either an email address or a username such as the administrator's "manu".
  const user = findUserByLogin(email);
  if (!user || !user.passwordHash) {
    res.status(401).json({ error: 'Those sign-in details are incorrect.' });
    return;
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    res.status(401).json({ error: 'Those sign-in details are incorrect.' });
    return;
  }
  setAuthCookie(res, signToken(user));
  res.json({ user: publicUser(user), quota: quotaFor(user) });
});

router.post('/guest', (req, res) => {
  if (!db.settings.guestEnabled) {
    res.status(403).json({ error: 'Guest access is disabled by the administrator.' });
    return;
  }
  const id = newId('gst');
  const user = createUser({
    email: `guest_${id}@voice-master.local`,
    name: 'Guest',
    passwordHash: '',
    authProvider: 'guest',
  });
  setAuthCookie(res, signToken(user));
  res.status(201).json({ user: publicUser(user), quota: quotaFor(user) });
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', attachUser, (req: AuthedRequest, res) => {
  if (!req.user) {
    res.json({ user: null, guestEnabled: db.settings.guestEnabled, googleEnabled: googleOAuthConfigured });
    return;
  }
  res.json({
    user: publicUser(req.user),
    quota: quotaFor(req.user),
    guestEnabled: db.settings.guestEnabled,
    googleEnabled: googleOAuthConfigured,
  });
});

router.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  const { name } = req.body ?? {};
  if (typeof name === 'string' && name.trim()) req.user!.name = name.trim().slice(0, 80);
  persist();
  res.json({ user: publicUser(req.user!) });
});

router.post('/password', requireAuth, async (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  const user = req.user!;
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  if (user.passwordHash && !(await verifyPassword(String(currentPassword ?? ''), user.passwordHash))) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  persist();
  res.json({ ok: true });
});

/**
 * Password reset. No email transport is configured, so the request is queued
 * for the administrator instead of pretending an email was sent.
 */
router.post('/forgot', (req, res) => {
  const { email } = req.body ?? {};
  if (validEmail(email)) {
    const user = findUserByEmail(email);
    if (user) {
      const token = crypto.randomBytes(24).toString('base64url');
      db.passwordResets.push({
        id: newId('rst'),
        userId: user.id,
        email: user.email,
        token,
        createdAt: new Date().toISOString(),
      });
      persist();
    }
  }
  res.json({
    ok: true,
    message:
      'If that email has an account, a reset request has been queued for the administrator. Email delivery is not configured on this deployment.',
  });
});

router.post('/reset', async (req, res) => {
  const { token, password } = req.body ?? {};
  if (typeof token !== 'string' || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'A reset token and a password of at least 8 characters are required.' });
    return;
  }
  const record = db.passwordResets.find((item) => item.token === token && !item.usedAt);
  if (!record) {
    res.status(400).json({ error: 'This reset link is invalid or has already been used.' });
    return;
  }
  const user = findUserById(record.userId);
  if (!user) {
    res.status(400).json({ error: 'This reset link is invalid.' });
    return;
  }
  user.passwordHash = await hashPassword(password);
  record.usedAt = new Date().toISOString();
  persist();
  res.json({ ok: true });
});

// ---- Administrator self-service sign-in details ----

/**
 * Lets the signed-in administrator rotate their username, display name or password.
 * The current password is always required so a hijacked session cannot take over
 * the admin account silently.
 */
router.patch('/admin-credentials', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access is required.' });
    return;
  }

  const { username, name, currentPassword, newPassword } = req.body ?? {};
  const wantsUsername = typeof username === 'string' && username.trim().length > 0;
  const wantsName = typeof name === 'string' && name.trim().length > 0;
  const wantsPassword = typeof newPassword === 'string' && newPassword.length > 0;

  if (!wantsUsername && !wantsName && !wantsPassword) {
    res.status(400).json({ error: 'Provide a new username, display name or password.' });
    return;
  }
  if (
    !user.passwordHash ||
    typeof currentPassword !== 'string' ||
    !(await verifyPassword(currentPassword, user.passwordHash))
  ) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (wantsUsername && !/^[a-z0-9._-]{3,40}$/i.test(username.trim())) {
    res.status(400).json({
      error: 'Username must be 3-40 characters using letters, numbers, dot, dash or underscore.',
    });
    return;
  }
  if (wantsPassword && newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }

  if (wantsUsername) {
    const nextUsername = username.trim().toLowerCase();
    const taken = findUserByLogin(nextUsername);
    if (taken && taken.id !== user.id) {
      res.status(409).json({ error: 'That username is already in use.' });
      return;
    }
    user.username = nextUsername;
  }
  if (wantsName) user.name = name.trim().slice(0, 80);
  if (wantsPassword) {
    user.passwordHash = await hashPassword(newPassword);
    user.mustChangePassword = false;
  }
  persist();
  res.json({ user: publicUser(user) });
});

// ---- Google sign-in (only when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET exist) ----

function redirectUri(req: import('express').Request): string {
  return `${req.protocol}://${req.get('host')}/api/auth/google/callback`;
}

router.get('/google', (req, res) => {
  if (!googleOAuthConfigured) {
    res.status(503).json({ error: 'Google sign-in is not configured on this deployment.' });
    return;
  }
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('vm_oauth_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000, path: '/' });
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', async (req, res) => {
  if (!googleOAuthConfigured) {
    res.status(503).send('Google sign-in is not configured.');
    return;
  }
  const { code, state } = req.query as { code?: string; state?: string };
  const expected = (req as import('express').Request & { cookies?: Record<string, string> }).cookies?.vm_oauth_state;
  if (!code || !state || !expected || state !== expected) {
    res.status(400).send('Google sign-in failed: invalid state. Please try again.');
    return;
  }

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: redirectUri(req),
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!tokenResponse.ok) throw new Error(`token exchange failed (${tokenResponse.status})`);
    const tokens = (await tokenResponse.json()) as { access_token?: string };
    if (!tokens.access_token) throw new Error('no access token');

    const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!profileResponse.ok) throw new Error(`profile fetch failed (${profileResponse.status})`);
    const profile = (await profileResponse.json()) as { email?: string; name?: string };

    if (!profile.email) throw new Error('Google account has no email');
    let user = findUserByEmail(profile.email);
    if (!user) {
      user = createUser({
        email: profile.email,
        name: profile.name ?? profile.email.split('@')[0],
        passwordHash: '',
        authProvider: 'google',
      });
    }
    setAuthCookie(res, signToken(user));
    res.redirect('/app');
  } catch (error) {
    res.status(502).send(`Google sign-in failed: ${(error as Error).message}`);
  }
});

export default router;
