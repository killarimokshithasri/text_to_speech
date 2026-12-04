import type { LangCode } from '../../../shared/language';
import type { VoiceStyle } from '../types';

export type VoiceGender = 'female' | 'male' | 'neutral';
export type VoiceQuality = 'neural' | 'standard' | 'preview';

export interface ProviderCapabilities {
  /** Provider can render SSML (used for emphasis). */
  ssml: boolean;
  /** Provider applies speaking rate itself (otherwise the audio pipeline does). */
  nativeSpeed: boolean;
  /** Provider applies pitch itself (otherwise the audio pipeline does). */
  nativePitch: boolean;
  nativeVolume: boolean;
  /** A single voice can speak several languages in one request. */
  mixedInOneRequest: boolean;
}

export interface TtsVoice {
  id: string;
  providerId: string;
  /** Provider-side voice identifier. */
  name: string;
  displayName: string;
  lang: LangCode;
  locale: string;
  gender: VoiceGender;
  accent: string;
  quality: VoiceQuality;
  languages: LangCode[];
  capabilities: ProviderCapabilities;
  note?: string;
}

export interface SynthesizeRequest {
  text: string;
  voice: TtsVoice;
  lang: LangCode;
  /** Already includes the style preset multiplier. */
  speed: number;
  /** Semitones, already includes the style preset offset. */
  pitchSemitones: number;
  volumeDb: number;
  style: VoiceStyle;
  emphasis?: boolean;
}

export interface SynthesizeResult {
  audio: Buffer;
  mime: string;
  extension: string;
  sampleRate: number;
}

export interface TtsProvider {
  id: string;
  label: string;
  description: string;
  docsUrl: string;
  /** Environment variables that activate this provider. */
  envKeys: string[];
  requiresKey: boolean;
  qualityNote: string;
  maxCharsPerRequest: number;
  capabilities: ProviderCapabilities;
  isConfigured(): boolean;
  listVoices(): Promise<TtsVoice[]>;
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
}

export const STYLE_PRESETS: Record<
  VoiceStyle,
  { label: string; rate: number; pitch: number; pauseScale: number; description: string }
> = {
  natural: { label: 'Natural', rate: 1, pitch: 0, pauseScale: 1, description: 'Balanced, everyday delivery' },
  conversational: {
    label: 'Conversational',
    rate: 1.05,
    pitch: 0.6,
    pauseScale: 0.88,
    description: 'Friendly, closer to a chat',
  },
  professional: {
    label: 'Professional',
    rate: 0.98,
    pitch: -0.6,
    pauseScale: 1.05,
    description: 'Steady corporate narration',
  },
  storytelling: {
    label: 'Storytelling',
    rate: 0.93,
    pitch: 1,
    pauseScale: 1.28,
    description: 'Expressive with longer pauses',
  },
  educational: {
    label: 'Educational',
    rate: 0.96,
    pitch: 0,
    pauseScale: 1.15,
    description: 'Clear classroom pacing',
  },
  news: { label: 'News narration', rate: 1.03, pitch: -1, pauseScale: 0.95, description: 'Crisp bulletin read' },
};

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
