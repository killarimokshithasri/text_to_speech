import { useEffect, useState } from 'react';
import { api, type ProviderStatus } from '../lib/api';

const PROVIDER_ENV: Array<{ id: string; keys: string; notes: string }> = [
  {
    id: 'google',
    keys: 'GOOGLE_TTS_API_KEY',
    notes: 'Google Cloud Text-to-Speech — neural Telugu (te-IN) and Indian English voices with SSML.',
  },
  {
    id: 'azure',
    keys: 'AZURE_SPEECH_KEY, AZURE_SPEECH_REGION',
    notes: 'Azure AI Speech — high-quality neural multilingual voices for Telugu and English.',
  },
  {
    id: 'sarvam',
    keys: 'SARVAM_API_KEY',
    notes: 'Sarvam AI — Indic-first speech models tuned for Telugu pronunciation.',
  },
];

const OTHER_ENV: Array<{ keys: string; notes: string }> = [
  { keys: 'GEMINI_API_KEY or OPENAI_API_KEY', notes: 'Optional: enables the AI text tools (grammar, translation, rewriting).' },
  { keys: 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET', notes: 'Optional: enables “Continue with Google”. Redirect URI is /api/auth/google/callback.' },
  { keys: 'ADMIN_EMAIL, ADMIN_PASSWORD', notes: 'Seeds the first administrator account on boot.' },
  { keys: 'ALLOW_GUEST', notes: 'Set to false to disable guest sessions. Defaults to enabled.' },
  { keys: 'DATA_DIR', notes: 'Where the database and generated audio are stored. Defaults to ./data.' },
  { keys: 'PUBLIC_URL', notes: 'Public origin used to build OAuth and password-reset links.' },
  { keys: 'JWT_SECRET', notes: 'Optional. A strong secret is generated and persisted automatically.' },
];

export default function Setup() {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    api
      .library()
      .then((library) => {
        setProviders(library.providers);
        setActive(library.provider.id);
      })
      .catch(() => setProviders([]));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Setup & configuration
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          This deployment always reports exactly which speech engine is active. No provider is ever pretended to be
          configured.
        </p>
      </div>

      <section className="card-surface p-5">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
          Active speech engine
        </h2>
        <p className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white">
          {active ? providers.find((provider) => provider.id === active)?.label ?? active : 'Loading…'}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          The keyless preview engine is used when no provider key is present. It produces real audio for Telugu and
          English, but its voices are preview-grade — add a provider key below for neural quality.
        </p>
        <div className="mt-4 space-y-2">
          {providers.map((provider) => (
            <div
              key={provider.id}
              className={`rounded-xl border px-3 py-2.5 text-xs ${
                provider.id === active
                  ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">{provider.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    provider.id === active
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : provider.configured
                        ? 'bg-brand-500/15 text-brand-700 dark:text-brand-300'
                        : 'bg-slate-200/70 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                  }`}
                >
                  {provider.id === active ? 'active' : provider.configured ? 'ready' : 'no key'}
                </span>
              </div>
              {provider.qualityNote && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{provider.qualityNote}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
          Speech provider keys
        </h2>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Add these in Settings → Environment variables. Keys stay on the server and are never sent to the browser.
          The first configured provider in this order wins: Google, Azure, Sarvam, preview.
        </p>
        <div className="mt-3 space-y-2">
          {PROVIDER_ENV.map((provider) => (
            <div key={provider.id} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5">
              <p className="font-mono text-[11px] font-semibold text-brand-700 dark:text-cyan-300">{provider.keys}</p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{provider.notes}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
          Optional integrations
        </h2>
        <ul className="mt-3 space-y-2">
          {OTHER_ENV.map((item) => (
            <li key={item.keys} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5">
              <p className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">{item.keys}</p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{item.notes}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="card-surface p-5">
        <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
          How mixed-language audio is built
        </h2>
        <ol className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <li>
            <span className="font-semibold">1. Detect.</span> Every character run is classified by script, so Telugu and
            English inside one sentence are separated without translating anything.
          </li>
          <li>
            <span className="font-semibold">2. Chunk.</span> Text is split on sentence and paragraph boundaries into
            provider-safe chunks, keeping context and ordering intact.
          </li>
          <li>
            <span className="font-semibold">3. Voice plan.</span> If the chosen voice speaks both languages, the whole
            chunk is synthesized in a single request so there is no seam. Otherwise each language segment goes to its
            own voice.
          </li>
          <li>
            <span className="font-semibold">4. Stitch.</span> Chunks are normalized, joined at 48 kHz mono with
            paragraph-aware pauses, loudness-matched, then exported to MP3, WAV and M4A.
          </li>
        </ol>
      </section>
    </div>
  );
}
