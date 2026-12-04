import { useEffect, useState, type FormEvent } from 'react';
import { api, type PronunciationEntry } from '../lib/api';

export default function Pronunciation() {
  const [entries, setEntries] = useState<PronunciationEntry[]>([]);
  const [written, setWritten] = useState('');
  const [spoken, setSpoken] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .pronunciations()
      .then((data) => setEntries(data.entries))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load pronunciation rules.'));
  }, []);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!written.trim() || !spoken.trim()) {
      setError('Both the written word and its spoken form are required.');
      return;
    }
    setBusy(true);
    try {
      const data = await api.addPronunciation({ written: written.trim(), spoken: spoken.trim(), caseSensitive });
      setEntries((list) => [data.entry, ...list]);
      setWritten('');
      setSpoken('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that rule.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.deletePronunciation(id);
      setEntries((list) => list.filter((entry) => entry.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete that rule.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Pronunciation control
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Teach the engine how to say difficult names, technical English terms and Telugu words. Rules apply only
          while audio is synthesized — the document you saved is never rewritten.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <form onSubmit={add} className="card-surface h-fit p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            New rule
          </h2>
          <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Written as
            <input
              value={written}
              onChange={(event) => setWritten(event.target.value)}
              placeholder="e.g. Kubernetes"
              className="field mt-1 text-sm"
            />
          </label>
          <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Spoken as
            <input
              value={spoken}
              onChange={(event) => setSpoken(event.target.value)}
              placeholder="e.g. కుబెర్నెటీస్"
              className="field mt-1 text-sm"
            />
          </label>
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(event) => setCaseSensitive(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Match exact case only
          </label>
          <button type="submit" disabled={busy} className="btn-primary mt-4 w-full py-2.5 text-sm">
            {busy ? 'Saving…' : 'Add rule'}
          </button>

          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500 dark:bg-white/5 dark:text-slate-400">
            <p className="font-semibold text-slate-600 dark:text-slate-300">Inline controls</p>
            <p className="mt-1">
              <code className="font-mono">[[pause:600]]</code> inserts a 600 ms pause,{' '}
              <code className="font-mono">[[em]]…[[/em]]</code> marks emphasis where the provider supports it. Both are
              stripped from the spoken audio and kept out of your saved text.
            </p>
          </div>
        </form>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Your rules
            </h2>
            <span className="text-[11px] text-slate-400">{entries.length} saved</span>
          </div>
          {entries.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              No rules yet. Words keep their natural pronunciation until you add a correction.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-200/70 dark:divide-white/10">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {entry.written} → <span className="text-brand-600 dark:text-cyan-300">{entry.spoken}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {entry.caseSensitive ? 'case sensitive' : 'case insensitive'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void remove(entry.id)}
                    className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
