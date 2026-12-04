import { LANGUAGES, type LangCode } from '../../../shared/language';
import { env } from '../env';
import {
  clamp,
  escapeXml,
  type ProviderCapabilities,
  type SynthesizeRequest,
  type SynthesizeResult,
  type TtsProvider,
  type TtsVoice,
  type VoiceGender,
} from './types';

const SUPPORTED: LangCode[] = ['te', 'en', 'hi', 'ta', 'kn', 'ml'];

const capabilities: ProviderCapabilities = {
  ssml: true,
  nativeSpeed: true,
  nativePitch: true,
  nativeVolume: true,
  mixedInOneRequest: false,
};

const ACCENTS: Record<LangCode, string> = {
  te: 'Telugu (India)',
  en: 'Indian English',
  hi: 'Hindi (India)',
  ta: 'Tamil (India)',
  kn: 'Kannada (India)',
  ml: 'Malayalam (India)',
};

interface AzureVoice {
  ShortName: string;
  DisplayName?: string;
  Gender?: string;
  Locale?: string;
  StyleList?: string[];
}

function langOf(locale: string | undefined): LangCode | null {
  if (!locale) return null;
  const code = locale.split('-')[0].toLowerCase() as LangCode;
  return SUPPORTED.includes(code) ? code : null;
}

function genderOf(value: string | undefined): VoiceGender {
  if (value === 'Male') return 'male';
  if (value === 'Female') return 'female';
  return 'neutral';
}

export const azureProvider: TtsProvider = {
  id: 'azure',
  label: 'Azure AI Speech',
  description:
    'Neural Telugu (te-IN) and Indian English (en-IN) voices from Azure, with SSML prosody and emphasis support.',
  docsUrl: 'https://learn.microsoft.com/azure/ai-services/speech-service/text-to-speech',
  envKeys: ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION'],
  requiresKey: true,
  qualityNote: 'Neural voices with native SSML. Mixed text is split per language and stitched by the audio pipeline.',
  maxCharsPerRequest: 3000,
  capabilities,
  isConfigured() {
    return Boolean(env.azureSpeechKey && env.azureSpeechRegion);
  },
  async listVoices(): Promise<TtsVoice[]> {
    const url = `https://${env.azureSpeechRegion}.tts.speech.microsoft.com/cognitiveservices/voices/list`;
    const response = await fetch(url, {
      headers: { 'Ocp-Apim-Subscription-Key': env.azureSpeechKey },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`Azure voice list failed (${response.status})`);
    }
    const payload = (await response.json()) as AzureVoice[];
    const voices: TtsVoice[] = [];
    for (const raw of payload) {
      const lang = langOf(raw.Locale);
      if (!lang) continue;
      const gender = genderOf(raw.Gender);
      voices.push({
        id: `azure:${raw.ShortName}`,
        providerId: 'azure',
        name: raw.ShortName,
        displayName: `${raw.DisplayName || raw.ShortName} · ${LANGUAGES[lang].label}`,
        lang,
        locale: raw.Locale ?? LANGUAGES[lang].bcp47,
        gender,
        accent: ACCENTS[lang],
        quality: 'neural',
        languages: [lang],
        capabilities,
        note: raw.StyleList?.length ? `Styles: ${raw.StyleList.slice(0, 6).join(', ')}` : undefined,
      });
    }
    return voices;
  },
  async synthesize(request: SynthesizeRequest): Promise<SynthesizeResult> {
    const ratePercent = Math.round((request.speed - 1) * 100);
    const pitchPercent = Math.round(request.pitchSemitones * 10);
    const inner = request.emphasis
      ? `<emphasis level="moderate">${escapeXml(request.text)}</emphasis>`
      : escapeXml(request.text);
    const ssml =
      `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${request.voice.locale}">` +
      `<voice name="${request.voice.name}">` +
      `<prosody rate="${ratePercent >= 0 ? '+' : ''}${clamp(ratePercent, -50, 100)}%" ` +
      `pitch="${pitchPercent >= 0 ? '+' : ''}${clamp(pitchPercent, -500, 500)}%" ` +
      `volume="${clamp(request.volumeDb, -20, 20) >= 0 ? '+' : ''}${clamp(request.volumeDb, -20, 20)}dB">` +
      `${inner}</prosody></voice></speak>`;

    const response = await fetch(`https://${env.azureSpeechRegion}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': env.azureSpeechKey,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
        'User-Agent': 'VoiceMasterAI',
      },
      body: ssml,
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Azure speech error (${response.status}): ${detail.slice(0, 300)}`);
    }

    return {
      audio: Buffer.from(await response.arrayBuffer()),
      mime: 'audio/mpeg',
      extension: 'mp3',
      sampleRate: 24000,
    };
  },
};
