import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function readSecret(): string {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv) return fromEnv;

  const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, 'jwt-secret.key');
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(keyFile, generated, { mode: 0o600 });
  return generated;
}

const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  dataDir,
  audioDir: path.join(dataDir, 'audio'),
  workDir: path.join(dataDir, 'work'),
  dbFile: path.join(dataDir, 'db.json'),
  jwtSecret: readSecret(),
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),

  // Speech providers (all optional — the keyless preview engine is always on).
  googleTtsApiKey: process.env.GOOGLE_TTS_API_KEY?.trim() || '',
  azureSpeechKey: process.env.AZURE_SPEECH_KEY?.trim() || '',
  azureSpeechRegion: process.env.AZURE_SPEECH_REGION?.trim() || '',
  sarvamApiKey: process.env.SARVAM_API_KEY?.trim() || '',

  // AI text tools
  geminiApiKey: (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim(),
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || '',

  // Google sign-in
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',

  // Administrator bootstrap. ADMIN_USERNAME is the sign-in name (default "manu"),
  // ADMIN_NAME the display name, ADMIN_EMAIL an optional email alias for the same
  // account and ADMIN_PASSWORD the password. Values saved in Settings always win.
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() || '',
  adminUsername: (process.env.ADMIN_USERNAME?.trim() || 'manu').toLowerCase(),
  adminName: process.env.ADMIN_NAME?.trim() || 'Manu',
  adminPassword: process.env.ADMIN_PASSWORD || 'mokshitha@123',
  allowGuest: (process.env.ALLOW_GUEST ?? 'true').toLowerCase() !== 'false',

  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobePath: process.env.FFPROBE_PATH || 'ffprobe',
};

fs.mkdirSync(env.audioDir, { recursive: true });
fs.mkdirSync(env.workDir, { recursive: true });

export const googleOAuthConfigured = Boolean(env.googleClientId && env.googleClientSecret);
export const aiProvider = env.geminiApiKey ? 'gemini' : env.openaiApiKey ? 'openai' : null;
