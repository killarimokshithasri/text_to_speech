import type { LangCode } from '../../shared/language';

export type PlanId = 'free' | 'premium';
export type Role = 'user' | 'admin';

export interface User {
  id: string;
  email: string;
  /** Optional sign-in name; the seeded administrator signs in as "manu". */
  username?: string;
  name: string;
  passwordHash: string;
  role: Role;
  plan: PlanId;
  authProvider: 'password' | 'google' | 'guest';
  createdAt: string;
  mustChangePassword?: boolean;
  avatarColor: string;
}

export interface Folder {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
}

export type PauseMode = 'short' | 'normal' | 'long';
export type PitchMode = 'low' | 'normal' | 'high';
export type VoiceStyle =
  | 'natural'
  | 'conversational'
  | 'professional'
  | 'storytelling'
  | 'educational'
  | 'news';

export interface VoiceSettings {
  /** Voice used for the dominant language and as fallback. */
  primaryVoiceId: string;
  /** Per-language voice overrides — this is what makes mixed text sound right. */
  languageVoices: Partial<Record<LangCode, string>>;
  /** Keep the per-language voices even when one multilingual voice could cover the chunk. */
  forceLanguageVoices?: boolean;
  speed: number;
  pitch: PitchMode;
  volume: number;
  pause: PauseMode;
  style: VoiceStyle;
  normalize: boolean;
}

export interface Project {
  id: string;
  userId: string;
  folderId: string | null;
  title: string;
  text: string;
  favorite: boolean;
  settings: VoiceSettings;
  createdAt: string;
  updatedAt: string;
  lastAudioId?: string;
}

export type ChunkStatus = 'pending' | 'running' | 'done' | 'failed';

export interface JobChunk {
  index: number;
  text: string;
  chars: number;
  status: ChunkStatus;
  attempts: number;
  error?: string;
  /** True when the chunk ends a sentence/paragraph — used for the final gap. */
  sentenceFinal?: boolean;
  segments: Array<{ text: string; lang: LangCode; pauseAfterMs?: number; emphasis?: boolean }>;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  status: JobStatus;
  progress: number;
  totalChunks: number;
  completedChunks: number;
  chunks: JobChunk[];
  providerId: string;
  providerLabel: string;
  voiceLabel: string;
  settings: VoiceSettings;
  characters: number;
  adjustedText: string;
  appliedPronunciation: Array<{ written: string; spoken: string; count: number }>;
  warnings: string[];
  error?: string;
  audioId?: string;
  durationSec?: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

export type AudioFormat = 'mp3' | 'wav' | 'm4a';

export interface GeneratedAudio {
  id: string;
  projectId: string;
  userId: string;
  jobId: string;
  title: string;
  providerId: string;
  voiceLabel: string;
  durationSec: number;
  characters: number;
  sampleRate: number;
  files: Partial<Record<AudioFormat, string>>;
  sizeBytes: number;
  createdAt: string;
}

export interface Pronunciation {
  id: string;
  userId: string;
  written: string;
  spoken: string;
  caseSensitive: boolean;
  createdAt: string;
}

export type UsageKind = 'tts' | 'preview' | 'ai';

export interface UsageRecord {
  id: string;
  userId: string;
  kind: UsageKind;
  characters: number;
  jobId?: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  active: boolean;
  createdAt: string;
}

export interface PasswordReset {
  id: string;
  userId: string;
  email: string;
  token: string;
  createdAt: string;
  usedAt?: string;
}

export interface AppSettings {
  guestEnabled: boolean;
  announcementsEnabled: boolean;
  freeCharsPerGeneration: number;
  freeDailyChars: number;
  freeDailyGenerations: number;
  premiumCharsPerGeneration: number;
  premiumDailyChars: number;
  premiumDailyGenerations: number;
  guestCharsPerGeneration: number;
  guestDailyChars: number;
  guestDailyGenerations: number;
  enabledLanguages: LangCode[];
}

export interface Database {
  version: number;
  users: User[];
  folders: Folder[];
  projects: Project[];
  jobs: Job[];
  audio: GeneratedAudio[];
  pronunciations: Pronunciation[];
  usage: UsageRecord[];
  announcements: Announcement[];
  passwordResets: PasswordReset[];
  settings: AppSettings;
}
