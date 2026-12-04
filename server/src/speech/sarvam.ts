import { LANGUAGES, type LangCode } from '../../../shared/language';
import { env } from '../env';
import {
  clamp,
  type ProviderCapabilities,
  type SynthesizeRequest,
  type SynthesizeResult,
  type TtsProvider,
  type TtsVoice,
} from './types';

/**
 * Sarvam AI (Bulbul) — India-first TTS provider. Optional: activated by
 * SARVAM_API_KEY. Kept behind the same adapter contract so the rest of the app
 * is unchanged when it is enabled.
 */

const SUPPORTED: LangCode[] = ['te', 'en', 'hi', 'ta', 'kn', 'ml'];

const SPEAKERS: Array<{ id: string; label: string; gender: 'female' | 'male' }> = [
  { id: 'anushka', label: 'Anushka', gender: 'female' },
  { id: 'abhilash', label: 'Abhilash', gender: 'male' },
];

const capabilities: ProviderCapabilities = {
  ssml: false,
  nativeSpeed: true,
  nativePitch: true,
  nativeVolume: true,
  mixedInOneRequest: false,
};

const voices: TtsVoice[] = SUPPORTED.flatMap((lang) =>
  SPEAKERS.map((speaker) => ({
    id: `sarvam:${lang}:${speaker.id}`,
    providerId: 'sarvam',
    name: `${speaker.id}:${LANGUAGES[lang].bcp47}`,
    displayName: `${LANGUAGES[lang].label} ${speaker.label} · ${speaker.gender === 'female' ? 'Female' : 'Male'}`,
    lang,
    locale: LANGUAGES[lang].bcp47,
    gender: speaker.gender,
    accent: `${LANGUAGES[lang].label} (India)`,
    quality: 'neural' as const,
    languages: [lang],
    capabilities,
  })),
);

export const sarvamProvider: TtsProvider = {
  id: 'sarvam',
  label: 'Sarvam AI (Bulbul)',
  description: 'Indian-language neural voices tuned for Telugu, Tamil, Kannada, Malayalam, Hindi and Indian English.',
  docsUrl: 'https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert',
  envKeys: ['SARVAM_API_KEY'],
  requiresKey: true,
  qualityNote: 'Neural Indian-language voices. Speed and pitch are applied by Sarvam; pauses by the audio pipeline.',
  maxCharsPerRequest: 480,
  capabilities,
  isConfigured() {
    return Boolean(env.sarvamApiKey);
  },
  async listVoices() {
    return voices;
  },
  async synthesize(request: SynthesizeRequest): Promise<SynthesizeResult> {
    const [, lang, speaker] = request.voice.id.split(':');
    const response = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'api-subscription-key': env.sarvamApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: [request.text],
        target_language_code: LANGUAGES[(lang as LangCode) ?? request.lang].bcp47,
        speaker: speaker ?? 'anushka',
        pitch: clamp(request.pitchSemitones, -12, 12) / 12,
        pace: clamp(request.speed, 0.5, 2),
        loudness: clamp(1 + request.volumeDb / 24, 0.5, 2),
        speech_sample_rate: 22050,
        enable_preprocessing: true,
        model: 'bulbul:v2',
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Sarvam TTS error (${response.status}): ${detail.slice(0, 300)}`);
    }

    const payload = (await response.json()) as { audios?: string[] };
    const encoded = payload.audios?.[0];
    if (!encoded) throw new Error('Sarvam TTS returned no audio');

    return { audio: Buffer.from(encoded, 'base64'), mime: 'audio/wav', extension: 'wav', sampleRate: 22050 };
  },
};
