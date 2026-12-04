import { Link } from 'react-router-dom';
import { useSession } from '../App';
import Logo from '../components/Logo';

const FEATURES = [
  {
    title: 'True mixed-language speech',
    body: 'Telugu and English are detected per word and spoken by a voice that actually supports both — no translated text, no wrong-script pronunciation.',
    icon: 'M4 12h3m2-6v12m4-15v18m4-10v6m4-3h1',
  },
  {
    title: 'Long-form, never truncated',
    body: 'Sentence-aware chunking keeps every paragraph in order, stitches audio back together and lets you retry only the chunks that failed.',
    icon: 'M4 6h16M4 12h12M4 18h8',
  },
  {
    title: 'Studio-grade output',
    body: 'Rendered at 48 kHz, loudness-normalised, then exported as MP3, WAV or M4A with filenames taken from your project title.',
    icon: 'M12 3v18M8 7v10M4 10v4m12-8v12m4-6v4',
  },
  {
    title: 'Pronunciation control',
    body: 'Teach the engine how to say names and technical terms. The original document is preserved; only the spoken version is adjusted.',
    icon: 'M3 12h4l3-7 4 14 3-7h4',
  },
];

const LANG_CHIPS = ['తెలుగు Telugu', 'English', 'हिन्दी Hindi', 'தமிழ் Tamil', 'ಕನ್ನಡ Kannada', 'മലയാളം Malayalam'];

export default function Landing() {
  const { user } = useSession();

  return (
    <div className="space-y-20 pb-10">
      {/* hero */}
      <section className="animate-fade-up pt-10 text-center sm:pt-16">
        <div className="mx-auto flex max-w-3xl flex-col items-center">
          <div className="mb-6 flex items-center gap-3 rounded-full border border-brand-500/25 bg-white/70 px-4 py-1.5 text-xs font-semibold text-brand-700 shadow-sm dark:bg-white/5 dark:text-cyan-200">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Telugu · English · Teluglish in one continuous audio track
          </div>

          <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-6xl dark:text-white">
            Turn Your Words Into
            <span className="gradient-text"> Natural Human Speech</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            VOICE MASTER AI converts Telugu, English and mixed Telugu-English text into clear,
            natural narration. It detects the language of every word, keeps your original wording
            and produces one continuous track you can download.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to={user ? '/studio' : '/register'} className="btn-primary px-7 py-3 text-base">
              {user ? 'Open the studio' : 'Start creating free'}
            </Link>
            <Link to="/pricing" className="btn-ghost px-7 py-3 text-base">
              See plans
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap justify-center gap-2">
            {LANG_CHIPS.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-slate-200 bg-white/60 px-3 py-1 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        {/* mixed-language sample */}
        <div className="mx-auto mt-12 max-w-4xl">
          <div className="card-surface overflow-hidden p-1">
            <div className="flex items-center gap-2 border-b border-slate-200/70 px-4 py-2.5 dark:border-white/10">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              <span className="ml-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                mixed input preview
              </span>
            </div>
            <div className="space-y-3 p-5 text-left text-[15px] leading-relaxed">
              <p>
                <span className="text-cyan-600 dark:text-cyan-300">నమస్కారం అందరికీ! </span>
                <span className="text-brand-600 dark:text-brand-300">Welcome to our English learning platform. </span>
                <span className="text-cyan-600 dark:text-cyan-300">ఈరోజు మనం కొత్త విషయాలు నేర్చుకోబోతున్నాం.</span>
              </p>
              <p>
                <span className="text-cyan-600 dark:text-cyan-300">మన </span>
                <span className="text-brand-600 dark:text-brand-300">college </span>
                <span className="text-cyan-600 dark:text-cyan-300">లో </span>
                <span className="text-brand-600 dark:text-brand-300">today examination </span>
                <span className="text-cyan-600 dark:text-cyan-300">ఉంది.</span>
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                <span className="rounded-full bg-cyan-500/10 px-2.5 py-1 font-semibold text-cyan-700 dark:text-cyan-300">Telugu segments → Telugu voice</span>
                <span className="rounded-full bg-brand-500/10 px-2.5 py-1 font-semibold text-brand-700 dark:text-brand-300">English segments → English voice</span>
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-700 dark:text-emerald-300">Stitched with natural pauses</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* features */}
      <section>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Built for real narration work
          </h2>
          <p className="mt-3 text-slate-600 dark:text-slate-300">
            Every control maps to something the speech engine actually does — nothing simulated.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="card-surface p-6 transition hover:-translate-y-0.5 hover:shadow-glow">
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500/15 to-cyan-400/15 text-brand-600 dark:text-cyan-300">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="h-5 w-5">
                  <path d={feature.icon} />
                </svg>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* workflow */}
      <section className="card-surface overflow-hidden p-8 sm:p-10">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              From document to narration in four steps
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              No translation, no rewriting, no silent edits to your text. The engine reads exactly
              what you wrote — only the voice changes between languages.
            </p>
            <Link to={user ? '/studio' : '/register'} className="btn-primary mt-6 px-6 py-2.5">
              {user ? 'Continue in the studio' : 'Create your free account'}
            </Link>
          </div>
          <ol className="space-y-4">
            {[
              ['Paste your script', 'Telugu, English or a mixture — the editor keeps paragraphs and punctuation intact.'],
              ['Detect & segment', 'Each run of text is tagged with its script, then packed into provider-safe chunks.'],
              ['Pick a voice & controls', 'Choose speed, pitch, pauses, style and per-language voices where needed.'],
              ['Listen, then download', 'Preview the result, retry failed chunks and export MP3, WAV or M4A.'],
            ].map(([title, body], index) => (
              <li key={title} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-cyan-500 text-xs font-bold text-white">
                  {index + 1}
                </span>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* honesty note */}
      <section className="mx-auto max-w-3xl text-center">
        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/70 px-5 py-4 text-sm text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200">
          <strong className="font-semibold">Honest about quality:</strong> voice clarity depends on the
          speech provider connected to this deployment. The studio always shows which engine is active
          and which voices it can really produce — no placeholder voices.
        </div>
        <div className="mt-8 flex items-center justify-center">
          <Logo size={44} withWordmark />
        </div>
      </section>
    </div>
  );
}
