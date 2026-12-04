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
  type VoiceQuality,
} from './types';

const API = 'https://texttospeech.googleapis.com/v1';
const SUPPORTED: LangCode[] = ['te', 'en', 'hi', 'ta', 'kn', 'ml'];

const capabilities: ProviderCapabilities = {
  ssml: true,
  nativeSpeed: true,
  nativePitch: true,
  nativeVolume: true,
  mixedInOneRequest: true,
};

const ACCENT_BY_LOCALE: Record<string, string> = {
  'en-IN': 'Indian English',
  'en-US': 'American English',
  'en-GB': 'British English',
  'en-AU': 'Australian English',
  'te-IN': 'Telugu (India)',
  'hi-IN': 'Hindi (India)',
  'ta-IN': 'Tamil (India)',
  'kn-IN': 'Kannada (India)',
  'ml-IN': 'Malayalam (India)',
};

function langOf(locale: string): LangCode | null {
  const code = locale.split('-')[0].toLowerCase() as LangCode;
  return SUPPORTED.includes(code) ? code : null;
}

function qualityOf(name: string): VoiceQuality {
  if (/Neural2|Studio|Chirp|Wavenet|Polyglot/i.test(name)) return 'neural';
  return 'standard';
}

function genderOf(value: string | undefined): VoiceGender {
  if (value === 'MALE') return 'male';
  if (value === 'FEMALE') return 'female';
  return 'neutral';
}

function displayNameOf(name: string, lang: LangCode, gender: VoiceGender): string {
  // te-IN-Standard-A -> Telugu Standard A
  const parts = name.split('-');
  const variant = parts.slice(2).join(' ');
  const genderWord = gender === 'female' ? 'Female' : gender === 'male' ? 'Male' : 'Neutral';
  return `${LANGUAGES[lang].label} ${variant || 'Standard'} · ${genderWord}`;
}

interface GoogleVoice {
  name: string;
  ssmlGender?: string;
  languageCodes?: string[];
  naturalSampleRateHertz?: number;
}

async function fetchVoices(): Promise<TtsVoice[]> {
  const url = `${API}/voices?key=${encodeURIComponent(env.googleTtsApiKey)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Google Cloud TTS voice list failed (${response.status}): ${detail.slice(0, 300)}`);
  }
  const payload = (await response.json()) as { voices?: GoogleVoice[] };
  const voices: TtsVoice[] = [];

  for (const raw of payload.voices ?? []) {
    const locales = raw.languageCodes ?? [];
    const supportedLocales = locales.filter((locale) => langOf(locale));
    if (!supportedLocales.length) continue;

    const primaryLocale = supportedLocales[0];
    const lang = langOf(primaryLocale);
    if (!lang) continue;
    const gender = genderOf(raw.ssmlGender);
    const quality = qualityOf(raw.name);
    const languages = Array.from(
      new Set(supportedLocales.map((locale) => langOf(locale)).filter((code): code is LangCode => Boolean(code))),
    );

    voices.push({
      id: `google:${raw.name}`,
      providerId: 'google',
      name: raw.name,
      displayName: displayNameOf(raw.name, lang, gender),
      lang,
      locale: primaryLocale,
      gender,
      accent: ACCENT_BY_LOCALE[primaryLocale] ?? primaryLocale,
      quality,
      languages,
      capabilities,
      note:
        languages.length > 1
          ? `Bilingual voice — can read ${languages.map((code) => LANGUAGES[code].label).join(' + ')} in one pass.`
          : undefined,
    });
  }

  return voices;
}

let voiceCache: { at: number; voices: TtsVoice[] } | null = null;

function buildSsml(request: SynthesizeRequest): string {
  const body = request.emphasis
    ? `<emphasis level="moderate">${escapeXml(request.text)}</emphasis>`
    : escapeXml(request.text);
  return `<speak>${body}</speak>`;
}

export const googleCloudProvider: TtsProvider = {
  id: 'google',
  label: 'Google Cloud Text-to-Speech',
  description:
    'Premium neural voices for Telugu, Indian English and the other supported languages. Supports SSML, speaking rate, pitch and volume natively.',
  docsUrl: 'https://cloud.google.com/text-to-speech/docs/basics',
  envKeys: ['GOOGLE_TTS_API_KEY'],
  requiresKey: true,
  qualityNote:
    'Neural voices. Telugu and Indian English are synthesised by dedicated te-IN / en-IN models, so mixed text switches to a native voice per language.',
  maxCharsPerRequest: 4500,
  capabilities,
  isConfigured() {
    return Boolean(env.googleTtsApiKey);
  },
  async listVoices() {
    if (voiceCache && Date.now() - voiceCache.at < 10 * 60 * 1000) return voiceCache.voices;
    const voices = await fetchVoices();
    voiceCache = { at: Date.now(), voices };
    return voices;
  },
  async synthesize(request: SynthesizeRequest): Promise<SynthesizeResult> {
    const body = {
      input: request.emphasis ? { ssml: buildSsml(request) } : { text: request.text },
      voice: { languageCode: request.voice.locale, name: request.voice.name },
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: clamp(request.speed, 0.25, 4),
        pitch: clamp(request.pitchSemitones, -20, 20),
        volumeGainDb: clamp(request.volumeDb, -16, 16),
      },
    };

    const response = await fetch(`${API}/text:synthesize?key=${encodeURIComponent(env.googleTtsApiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Google Cloud TTS error (${response.status}): ${detail.slice(0, 400)}`);
    }

    const payload = (await response.json()) as { audioContent?: string };
    if (!payload.audioContent) throw new Error('Google Cloud TTS returned no audio');
    return {
      audio: Buffer.from(payload.audioContent, 'base64'),
      mime: 'audio/mpeg',
      extension: 'mp3',
      sampleRate: 24000,
    };
  },
};
