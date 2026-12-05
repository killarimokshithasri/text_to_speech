import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env';
import type { AppSettings, Database } from './types';

const DEFAULT_SETTINGS: AppSettings = {
  guestEnabled: env.allowGuest,
  announcementsEnabled: true,
  freeCharsPerGeneration: 10000,
  freeDailyChars: 50000,
  freeDailyGenerations: 15,
  premiumCharsPerGeneration: 100000,
  premiumDailyChars: 600000,
  premiumDailyGenerations: 200,
  guestCharsPerGeneration: 600,
  guestDailyChars: 1500,
  guestDailyGenerations: 3,
  enabledLanguages: ['te', 'en', 'hi', 'ta', 'kn', 'ml'],
};

function emptyDatabase(): Database {
  return {
    version: 1,
    users: [],
    folders: [],
    projects: [],
    jobs: [],
    audio: [],
    pronunciations: [],
    usage: [],
    announcements: [],
    passwordResets: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

class Store {
  private data: Database;
  private saveTimer: NodeJS.Timeout | null = null;
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    this.data = this.load();
  }

  private load(): Database {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Database;
        const base = emptyDatabase();
        return {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...(parsed.settings ?? {}) },
        };
      }
    } catch (error) {
      console.error('[db] failed to read database, starting fresh:', error);
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        if (fs.existsSync(this.file)) fs.copyFileSync(this.file, backup);
      } catch {
        /* ignore */
      }
    }
    const fresh = emptyDatabase();
    this.data = fresh;
    this.flush();
    return fresh;
  }

  get db(): Database {
    return this.data;
  }

  /** Schedule an atomic write. Cheap enough for this workload. */
  touch(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, 120);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (error) {
      console.error('[db] failed to persist database:', error);
    }
  }

  settings(): AppSettings {
    return this.data.settings;
  }
}

export const store = new Store(env.dbFile);
export const db = store.db;

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

export function persist(): void {
  store.touch();
}

export function flushDb(): void {
  store.flush();
}

export function findUserById(id: string) {
  return db.users.find((user) => user.id === id);
}

export function findUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return db.users.find((user) => user.email.toLowerCase() === normalized);
}

export function findUserByLogin(identifier: string) {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return undefined;
  return db.users.find(
    (user) =>
      user.email.toLowerCase() === normalized || (user.username ?? '').toLowerCase() === normalized,
  );
}

export function publicUser(user: { id: string; email: string; username?: string; name: string; role: string; plan: string; createdAt: string; avatarColor: string; authProvider: string; mustChangePassword?: boolean }) {
  return {
    id: user.id,
    email: user.email,
    username: user.username ?? null,
    name: user.name,
    role: user.role,
    plan: user.plan,
    createdAt: user.createdAt,
    avatarColor: user.avatarColor,
    authProvider: user.authProvider,
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

process.on('exit', () => store.flush());
process.on('SIGINT', () => {
  store.flush();
  process.exit(0);
});
process.on('SIGTERM', () => {
  store.flush();
  process.exit(0);
});
