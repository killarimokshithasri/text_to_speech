import { LANGUAGES, type LangCode } from '../../../shared/language';
import type { SynthesizeRequest, SynthesizeResult, TtsProvider, TtsVoice } from './types';

/**
 * Keyless preview engine.
 *
 * Uses Google's public "read aloud" voice endpoint, which returns real MP3
 * speech for Telugu, English and the other supported Indian languages without
 * an API key. It is deliberately labelled as a preview engine in the UI: the
 * voices are clear but not neural, it has no SSML and a ~190 character request
 * limit (handled by the chunker). Adding GOOGLE_TTS_API_KEY switches the app to
 * premium neural voices automatically.
 */

const ENDPOINT = 'https://translate.google.com/translate_tts';
const MAX_CHARS = 180;

const TL_CODES: Record<LangCode, string> = {
  te: 'te',
  en: 'en',
  hi: 'hi',
  ta: 'ta',
  kn: 'kn',
  ml: 'ml',
};

const ACCENTS: Record<LangCode, string> = {
  te: 'Telugu (India)',
  en: 'English (neutral)',
  hi: 'Hindi (India)',
  ta: 'Tamil (India)',
  kn: 'Kannada (India)',
  ml: 'Malayalam (India)',
};

const capabilities = {
  ssml: false,
  nativeSpeed: false,
  nativePitch: false,
  nativeVolume: false,
  mixedInOneRequest: false,
};

const VOICES: TtsVoice[] = (Object.keys(TL_CODES) as LangCode[]).map((lang) => ({
  id: `preview:${lang}`,
  providerId: 'preview',
  name: lang,
  displayName: `${LANGUAGES[lang].label} Voice`,
  lang,
  locale: LANGUAGES[lang].bcp47,
  gender: 'neutral',
  accent: ACCENTS[lang],
  quality: 'preview',
  languages: [lang],
  capabilities,
  note: 'Free preview voice — clear but not neural.',
}));

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

async function requestSpeech(text: string, tl: string, attempt = 0): Promise<SynthesizeResult> {
  const url = new URL(ENDPOINT);
  url.searchParams.set('ie', 'UTF-8');
  url.searchParams.set('client', 'tw-ob');
  url.searchParams.set('tl', tl);
  url.searchParams.set('q', text);
  url.searchParams.set('ttsspeed', '1');
  url.searchParams.set('total', '1');
  url.searchParams.set('idx', '0');
  url.searchParams.set('textlen', String(text.length));

  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'audio/mpeg,*/*' },
    signal: AbortSignal.timeout(20_000),
  }).catch((error: unknown) => {
    throw new Error(`Preview engine unreachable: ${(error as Error).message}`);
  });

  if (!response.ok) {
    if (attempt < 2 && (response.status === 429 || response.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      return requestSpeech(text, tl, attempt + 1);
    }
    throw new Error(`Preview engine returned HTTP ${response.status}`);
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.byteLength < 512) {
    throw new Error('Preview engine returned an empty audio clip');
  }

  return { audio, mime: 'audio/mpeg', extension: 'mp3', sampleRate: 24000 };
}

export const previewProvider: TtsProvider = {
  id: 'preview',
  label: 'Preview engine (free, no key)',
  description:
    'Built-in voice engine that works without any API key. Real speech for Telugu, English, Hindi, Tamil, Kannada and Malayalam. Speech rate, pitch, volume and pauses are applied by the audio pipeline.',
  docsUrl: 'https://cloud.google.com/text-to-speech/docs/basics',
  envKeys: [],
  requiresKey: false,
  qualityNote:
    'Preview quality: clear and understandable, but not neural. Add GOOGLE_TTS_API_KEY for premium neural voices with SSML, pitch and style control.',
  maxCharsPerRequest: MAX_CHARS,
  capabilities,
  isConfigured() {
    return true;
  },
  async listVoices() {
    return VOICES;
  },
  async synthesize(request: SynthesizeRequest) {
    const text = request.text.trim();
    if (!text) throw new Error('Empty text');
    if (text.length > MAX_CHARS + 20) {
      throw new Error(`Preview engine limit is ${MAX_CHARS} characters per request`);
    }
    return requestSpeech(text, TL_CODES[request.lang] ?? 'en');
  },
};
