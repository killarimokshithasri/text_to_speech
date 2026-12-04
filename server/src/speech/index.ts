import fs from 'node:fs';
import path from 'node:path';
import type { LangCode } from '../../../shared/language';
import { env } from '../env';
import { azureProvider } from './azure';
import { googleCloudProvider } from './google';
import { previewProvider } from './preview';
import { sarvamProvider } from './sarvam';
import type { TtsProvider, TtsVoice } from './types';

/** Priority order: the first configured provider wins. */
const PROVIDERS: TtsProvider[] = [googleCloudProvider, azureProvider, sarvamProvider, previewProvider];

export interface ProviderStatus {
  id: string;
  label: string;
  description: string;
  docsUrl: string;
  envKeys: string[];
  requiresKey: boolean;
  configured: boolean;
  active: boolean;
  qualityNote: string;
  maxCharsPerRequest: number;
  capabilities: TtsProvider['capabilities'];
}

export function activeProvider(): TtsProvider {
  return PROVIDERS.find((provider) => provider.isConfigured()) ?? previewProvider;
}

export function providerStatuses(): ProviderStatus[] {
  const active = activeProvider();
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    description: provider.description,
    docsUrl: provider.docsUrl,
    envKeys: provider.envKeys,
    requiresKey: provider.requiresKey,
    configured: provider.isConfigured(),
    active: provider.id === active.id,
    qualityNote: provider.qualityNote,
    maxCharsPerRequest: provider.maxCharsPerRequest,
    capabilities: provider.capabilities,
  }));
}

interface VoiceCacheEntry {
  at: number;
  providerId: string;
  voices: TtsVoice[];
}

let cache: VoiceCacheEntry | null = null;
const CACHE_TTL = 10 * 60 * 1000;

export async function listVoices(force = false): Promise<TtsVoice[]> {
  const provider = activeProvider();
  if (!force && cache && cache.providerId === provider.id && Date.now() - cache.at < CACHE_TTL) {
    return cache.voices;
  }
  const voices = await provider.listVoices();
  cache = { at: Date.now(), providerId: provider.id, voices };
  return voices;
}

export async function findVoice(voiceId: string): Promise<TtsVoice | undefined> {
  const voices = await listVoices();
  return voices.find((voice) => voice.id === voiceId);
}

/** Best available voice for a language, preferring the requested voice. */
export function pickVoiceForLanguage(
  voices: TtsVoice[],
  lang: LangCode,
  preferredVoiceId?: string,
): { voice?: TtsVoice; warning?: string } {
  if (preferredVoiceId) {
    const preferred = voices.find((voice) => voice.id === preferredVoiceId);
    if (preferred && preferred.languages.includes(lang)) return { voice: preferred };
  }
  const exact = voices.find((voice) => voice.languages.includes(lang));
  if (exact) {
    return {
      voice: exact,
      warning: preferredVoiceId
        ? `The selected voice cannot speak ${lang.toUpperCase()}; “${exact.displayName}” was used for that part.`
        : undefined,
    };
  }
  return {
    warning: `The active provider has no ${lang.toUpperCase()} voice. Add a provider that supports it for accurate pronunciation.`,
  };
}

const PREVIEW_TEXT: Record<LangCode, string> = {
  te: 'నమస్కారం! ఇది మీ ఎంపిక చేసిన వాయిస్ ప్రివ్యూ. తెలుగు మరియు English రెండూ స్పష్టంగా వినిపిస్తాయి.',
  en: 'Hello! This is a short preview of the selected voice. It reads English clearly and naturally.',
  hi: 'नमस्ते! यह चुनी गई आवाज़ का एक छोटा पूर्वावलोकन है।',
  ta: 'வணக்கம்! இது தேர்ந்தெடுத்த குரலின் சிறு முன்னோட்டம்.',
  kn: 'ನಮಸ್ಕಾರ! ಇದು ಆಯ್ಕೆ ಮಾಡಿದ ಧ್ವನಿಯ ಸಣ್ಣ ಮುನ್ನೋಟ.',
  ml: 'നമസ്കാരം! ഇത് തിരഞ്ഞെടുത്ത ശബ്ദത്തിന്റെ ചെറിയ പ്രിവ്യൂ ആണ്.',
};

export interface PreviewResult {
  filePath: string;
  mime: string;
}

export async function voicePreview(voice: TtsVoice): Promise<PreviewResult> {
  const dir = path.join(env.dataDir, 'previews');
  fs.mkdirSync(dir, { recursive: true });
  const safeId = voice.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(dir, `${safeId}.mp3`);
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 1024) {
    return { filePath, mime: 'audio/mpeg' };
  }

  const provider = PROVIDERS.find((item) => item.id === voice.providerId);
  if (!provider || !provider.isConfigured()) {
    throw new Error(`Provider “${voice.providerId}” is not configured`);
  }

  const lang = voice.lang;
  const text = PREVIEW_TEXT[lang] ?? PREVIEW_TEXT.en;
  const result = await provider.synthesize({
    text,
    voice,
    lang,
    speed: 1,
    pitchSemitones: 0,
    volumeDb: 0,
    style: 'natural',
  });

  const target = result.extension === 'mp3' ? filePath : filePath.replace(/\.mp3$/, `.${result.extension}`);
  fs.writeFileSync(target, result.audio);
  return { filePath: target, mime: result.mime };
}

export type { TtsProvider, TtsVoice } from './types';
export { STYLE_PRESETS } from './types';
