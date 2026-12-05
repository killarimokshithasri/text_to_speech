export type LangCode = 'te' | 'en' | 'hi' | 'ta' | 'kn' | 'ml' | 'other';

export interface SessionUser {
  id: string;
  email: string;
  username: string | null;
  name: string;
  role: 'user' | 'admin';
  plan: 'free' | 'premium';
  authProvider: 'password' | 'google' | 'guest';
  createdAt: string;
  avatarColor: string;
}

export interface Quota {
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

export interface Voice {
  id: string;
  providerId: string;
  name: string;
  displayName: string;
  lang: LangCode;
  locale: string;
  gender: 'female' | 'male' | 'neutral';
  accent: string;
  quality: 'neural' | 'standard' | 'preview';
  languages: LangCode[];
  capabilities: {
    ssml: boolean;
    nativeSpeed: boolean;
    nativePitch: boolean;
    nativeVolume: boolean;
    mixedInOneRequest: boolean;
  };
  note?: string;
}

export interface ProviderStatus {
  id: string;
  label: string;
  configured: boolean;
  qualityNote?: string;
  docsUrl?: string;
  envKeys?: string[];
  requiresKey?: boolean;
  note?: string;
}

export interface LanguageMeta {
  code: LangCode;
  label: string;
  nativeLabel: string;
  script: string;
}

export interface StyleMeta {
  id: string;
  label: string;
  description: string;
  rate: number;
  pitch: number;
  pauseScale: number;
}

export interface Library {
  provider: {
    id: string;
    label: string;
    description: string;
    qualityNote: string;
    maxCharsPerRequest: number;
    capabilities: Voice['capabilities'];
  };
  providers: ProviderStatus[];
  voices: Voice[];
  languages: LanguageMeta[];
  styles: StyleMeta[];
  ai: { configured: boolean; model: string | null };
  payments: { enabled: boolean; note: string };
  quota: Quota | null;
}

export type VoiceStyle =
  | 'natural'
  | 'conversational'
  | 'professional'
  | 'storytelling'
  | 'educational'
  | 'news';

export interface VoiceSettings {
  primaryVoiceId: string;
  languageVoices: Partial<Record<LangCode, string>>;
  forceLanguageVoices?: boolean;
  speed: number;
  pitch: 'low' | 'normal' | 'high';
  volume: number;
  pause: 'short' | 'normal' | 'long';
  style: VoiceStyle;
  normalize: boolean;
}

export interface ChunkView {
  index: number;
  chars: number;
  status: 'pending' | 'rendering' | 'done' | 'failed';
  attempts: number;
  error?: string;
  preview: string;
  languages: LangCode[];
}

export interface JobView {
  id: string;
  projectId: string | null;
  title: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  totalChunks: number;
  completedChunks: number;
  remainingChunks: number;
  failedChunks: number;
  characters: number;
  providerLabel: string;
  voiceLabel: string;
  settings: VoiceSettings;
  warnings: string[];
  error?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  durationSec?: number;
  audio: { id: string; durationSec: number; sampleRate: number; formats: string[] } | null;
  chunks: ChunkView[];
  appliedPronunciation?: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  folderId: string | null;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  characters: number;
  words: number;
  languages: LangCode[];
  voiceLabel: string | null;
  audio: { id: string; durationSec: number; createdAt: string; formats: string[] } | null;
  preview: string;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: string;
}

export interface PronunciationEntry {
  id: string;
  written: string;
  spoken: string;
  caseSensitive: boolean;
  createdAt: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, { credentials: 'include', ...init, headers });
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data?.code);
  }
  return data as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

export const api = {
  session: () =>
    request<{ user: SessionUser | null; quota?: Quota; guestEnabled: boolean; googleEnabled: boolean }>(
      '/auth/me',
    ),
  login: (email: string, password: string) => post<{ user: SessionUser; quota: Quota }>('/auth/login', { email, password }),
  register: (name: string, email: string, password: string) =>
    post<{ user: SessionUser; quota: Quota }>('/auth/register', { name, email, password }),
  guest: () => post<{ user: SessionUser; quota: Quota }>('/auth/guest'),
  logout: () => post<{ ok: boolean }>('/auth/logout'),
  forgot: (email: string) => post<{ ok: boolean; message: string; resetToken?: string }>('/auth/forgot', { email }),
  reset: (token: string, password: string) => post<{ ok: boolean }>('/auth/reset', { token, password }),
  updateProfile: (body: { name?: string }) => patch<{ user: SessionUser }>('/me', body),
  updateAdminCredentials: (body: {
    username?: string;
    name?: string;
    currentPassword: string;
    newPassword?: string;
  }) => patch<{ user: SessionUser }>('/auth/admin-credentials', body),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ ok: boolean }>('/me/password', { currentPassword, newPassword }),
  usage: () =>
    request<{
      quota: Quota;
      totals: { characters: number; generations: number; audioMinutes: number };
      records: Array<{ id: string; characters: number; createdAt: string; providerLabel: string; title: string }>;
    }>('/me/usage'),
  library: () => request<Library>('/voices'),
  generate: (body: {
    text: string;
    parts?: Array<{ text: string; lang: LangCode; voiceId?: string }>;
    title?: string;
    projectId?: string;
    folderId?: string | null;
    settings: VoiceSettings;
    usePronunciation?: boolean;
  }) => post<{ job: JobView; projectId: string | null; stats: unknown; quota: Quota }>('/jobs', body),
  job: (id: string) => request<{ job: JobView }>(`/jobs/${id}`),
  retryJob: (id: string) => post<{ job: JobView }>(`/jobs/${id}/retry`),
  cancelJob: (id: string) => post<{ job: JobView }>(`/jobs/${id}/cancel`),
  projects: () => request<{ projects: ProjectSummary[]; folders: Folder[] }>('/projects'),
  project: (id: string) =>
    request<{
      project: ProjectSummary & { text: string; settings: VoiceSettings };
      audios: Array<{
        id: string;
        title: string;
        durationSec: number;
        characters: number;
        voiceLabel: string;
        createdAt: string;
        formats: string[];
        sampleRate: number;
      }>;
      jobs: Array<{ id: string; status: string; progress: number; createdAt: string; error?: string }>;
    }>(`/projects/${id}`),
  createProject: (body: { title?: string; text: string; folderId?: string | null; settings?: VoiceSettings }) =>
    post<{ project: ProjectSummary }>('/projects', body),
  updateProject: (id: string, body: Record<string, unknown>) =>
    patch<{ project: ProjectSummary }>(`/projects/${id}`, body),
  deleteProject: (id: string) => request<{ ok: boolean }>(`/projects/${id}`, { method: 'DELETE' }),
  createFolder: (name: string) => post<{ folder: Folder }>('/projects/folders', { name }),
  deleteFolder: (id: string) => request<{ ok: boolean }>(`/projects/folders/${id}`, { method: 'DELETE' }),
  pronunciations: () => request<{ entries: PronunciationEntry[] }>('/pronunciations'),
  addPronunciation: (body: { written: string; spoken: string; caseSensitive: boolean }) =>
    post<{ entry: PronunciationEntry }>('/pronunciations', body),
  deletePronunciation: (id: string) =>
    request<{ ok: boolean }>(`/pronunciations/${id}`, { method: 'DELETE' }),
  aiTools: () =>
    request<{ configured: boolean; model: string | null; note: string; tools: Array<{ id: string; label: string; description: string }> }>(
      '/ai/tools',
    ),
  runAiTool: (tool: string, text: string) =>
    post<{ result: string; provider: string; model: string; tool: string; original: string }>('/ai/run', { tool, text }),
  adminOverview: () => request<any>('/admin/overview'),
  adminUsers: () => request<{ users: any[] }>('/admin/users'),
  adminUpdateUser: (id: string, body: Record<string, unknown>) => patch<{ user: any }>(`/admin/users/${id}`, body),
  adminDeleteUser: (id: string) => request<{ ok: boolean }>(`/admin/users/${id}`, { method: 'DELETE' }),
  adminJobs: () => request<{ jobs: any[] }>('/admin/jobs'),
  adminSettings: () => request<{ settings: any }>('/admin/settings'),
  adminUpdateSettings: (body: Record<string, unknown>) => patch<{ settings: any }>('/admin/settings', body),
  adminAnnouncement: (body: { title: string; body: string }) => post<{ ok: boolean }>('/admin/announcements', body),
};

export const audioUrl = (audioId: string, format = 'mp3') => `/api/audio/${audioId}/file/${format}`;
export const downloadUrl = (audioId: string, format: string) =>
  `/api/audio/${audioId}/download/${format}`;
export const previewUrl = (voiceId: string) => `/api/voices/${encodeURIComponent(voiceId)}/preview`;

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
