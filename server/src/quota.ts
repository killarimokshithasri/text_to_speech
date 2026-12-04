import { db } from './db';
import type { User } from './types';

export interface QuotaSnapshot {
  plan: 'free' | 'premium' | 'guest';
  charsPerGeneration: number;
  dailyChars: number;
  dailyGenerations: number;
  usedCharsToday: number;
  usedGenerationsToday: number;
  remainingCharsToday: number;
  remainingGenerations: number;
  savedProjectLimit: number | null;
}

function startOfToday(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

export function quotaFor(user: User): QuotaSnapshot {
  const settings = db.settings;
  const isGuest = user.authProvider === 'guest';
  const isPremium = user.plan === 'premium' && !isGuest;

  const charsPerGeneration = isGuest
    ? settings.guestCharsPerGeneration
    : isPremium
      ? settings.premiumCharsPerGeneration
      : settings.freeCharsPerGeneration;
  const dailyChars = isGuest ? settings.guestDailyChars : isPremium ? settings.premiumDailyChars : settings.freeDailyChars;
  const dailyGenerations = isGuest
    ? settings.guestDailyGenerations
    : isPremium
      ? settings.premiumDailyGenerations
      : settings.freeDailyGenerations;

  const since = startOfToday();
  const today = db.usage.filter((record) => record.userId === user.id && new Date(record.createdAt).getTime() >= since);
  const usedCharsToday = today.filter((r) => r.kind === 'tts').reduce((sum, r) => sum + r.characters, 0);
  const usedGenerationsToday = today.filter((r) => r.kind === 'tts').length;

  return {
    plan: isGuest ? 'guest' : isPremium ? 'premium' : 'free',
    charsPerGeneration,
    dailyChars,
    dailyGenerations,
    usedCharsToday,
    usedGenerationsToday,
    remainingCharsToday: Math.max(0, dailyChars - usedCharsToday),
    remainingGenerations: Math.max(0, dailyGenerations - usedGenerationsToday),
    savedProjectLimit: isPremium ? null : 10,
  };
}

export interface QuotaCheck {
  ok: boolean;
  code?: 'quota_chars' | 'quota_daily_chars' | 'quota_daily_generations' | 'quota_projects';
  message?: string;
}

export function checkGenerationQuota(user: User, characters: number): QuotaCheck {
  const quota = quotaFor(user);
  if (characters > quota.charsPerGeneration) {
    return {
      ok: false,
      code: 'quota_chars',
      message: `Your ${quota.plan} plan allows ${quota.charsPerGeneration.toLocaleString()} characters per generation. This text has ${characters.toLocaleString()}. Shorten the text or upgrade for longer narration.`,
    };
  }
  if (quota.remainingGenerations <= 0) {
    return {
      ok: false,
      code: 'quota_daily_generations',
      message: `You have used all ${quota.dailyGenerations} generations available today on the ${quota.plan} plan.`,
    };
  }
  if (characters > quota.remainingCharsToday) {
    return {
      ok: false,
      code: 'quota_daily_chars',
      message: `Only ${quota.remainingCharsToday.toLocaleString()} characters remain in today's ${quota.plan} allowance.`,
    };
  }
  return { ok: true };
}

export function checkProjectQuota(user: User): QuotaCheck {
  const quota = quotaFor(user);
  if (quota.savedProjectLimit === null) return { ok: true };
  const count = db.projects.filter((project) => project.userId === user.id).length;
  if (count >= quota.savedProjectLimit) {
    return {
      ok: false,
      code: 'quota_projects',
      message: `The ${quota.plan} plan stores up to ${quota.savedProjectLimit} projects. Delete an old project or upgrade for unlimited projects.`,
    };
  }
  return { ok: true };
}
