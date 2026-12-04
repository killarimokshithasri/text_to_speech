import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../App';
import { api, type Library } from '../lib/api';

const PLANS = [
  {
    id: 'free' as const,
    name: 'Free',
    price: '₹0',
    cadence: 'forever',
    blurb: 'Everything you need to try bilingual narration.',
    features: [
      'Standard neural voices',
      'Character limit per generation',
      'Daily generation allowance',
      'MP3 and WAV downloads',
      'Project history',
    ],
  },
  {
    id: 'premium' as const,
    name: 'Premium',
    price: '₹499',
    cadence: 'per month',
    blurb: 'For creators publishing long-form Telugu and English audio.',
    features: [
      'Higher character limits',
      'More generations per day',
      'Premium voices where licensed',
      'Long-form text conversion',
      'Advanced audio settings',
      'Unlimited saved projects',
    ],
    highlight: true,
  },
];

export default function Pricing() {
  const { quota, user } = useSession();
  const [library, setLibrary] = useState<Library | null>(null);

  useEffect(() => {
    api
      .library()
      .then(setLibrary)
      .catch(() => setLibrary(null));
  }, []);

  const payments = library?.payments;

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          Simple, honest pricing
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500 dark:text-slate-400">
          Start free with real Telugu, English and mixed-language speech. Upgrade when your scripts get longer.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {PLANS.map((plan) => {
          const current = user?.plan === plan.id || (plan.id === 'free' && user?.plan !== 'premium');
          return (
            <section
              key={plan.id}
              className={`card-surface relative flex flex-col p-6 ${
                plan.highlight ? 'ring-2 ring-brand-500/60' : ''
              }`}
            >
              {plan.highlight && (
                <span className="absolute right-4 top-4 rounded-full bg-brand-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                  Most popular
                </span>
              )}
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{plan.name}</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{plan.blurb}</p>
              <p className="mt-4 font-display text-3xl font-extrabold text-slate-900 dark:text-white">
                {plan.price}
                <span className="ml-1 text-xs font-medium text-slate-400">{plan.cadence}</span>
              </p>

              <ul className="mt-4 space-y-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
                    <span className="mt-0.5 text-brand-500">✓</span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              {plan.id === 'premium' && (
                <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500 dark:bg-white/5 dark:text-slate-400">
                  {payments && !payments.enabled
                    ? payments.note
                    : 'Checkout is available on this deployment.'}
                </div>
              )}

              <div className="mt-auto pt-5">
                {current ? (
                  <span className="btn-ghost w-full cursor-default justify-center py-2.5 text-sm">
                    {user ? 'Current plan' : 'Free while signed out'}
                  </span>
                ) : payments?.enabled ? (
                  <button type="button" className="btn-primary w-full py-2.5 text-sm" disabled>
                    Checkout coming soon
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    title="Payment processing is not configured"
                    className="btn-ghost w-full cursor-not-allowed justify-center py-2.5 text-sm opacity-70"
                  >
                    Upgrades unavailable
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {quota && (
        <div className="card-surface p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Your current limits
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            {[
              ['Characters / generation', quota.charsPerGeneration.toLocaleString()],
              ['Characters / day', quota.dailyChars.toLocaleString()],
              ['Generations / day', String(quota.dailyGenerations)],
              ['Saved projects', quota.savedProjectLimit === null ? 'Unlimited' : String(quota.savedProjectLimit)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
                <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-slate-400">
            Limits are enforced on the server for every generation request.
          </p>
        </div>
      )}

      <div className="text-center">
        <Link to={user ? '/studio' : '/register'} className="btn-primary px-6 py-3 text-sm">
          {user ? 'Back to studio' : 'Create a free account'}
        </Link>
      </div>
    </div>
  );
}
