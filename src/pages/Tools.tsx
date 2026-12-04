import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

const DRAFT_KEY = 'vm-draft-v1';

type ToolMeta = { id: string; label: string; description: string };

export default function ToolsPage() {
  const [meta, setMeta] = useState<{
    configured: boolean;
    model: string | null;
    note: string;
    tools: ToolMeta[];
  } | null>(null);
  const [text, setText] = useState('');
  const [tool, setTool] = useState('grammar');
  const [result, setResult] = useState<{ result: string; provider: string; model: string; original: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .aiTools()
      .then(setMeta)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load AI tools.'));
  }, []);

  async function run() {
    if (!text.trim()) {
      setError('Enter some text first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await api.runAiTool(tool, text);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The AI tool could not run.');
    } finally {
      setBusy(false);
    }
  }

  function sendToStudio(value: string) {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      const draft = raw ? JSON.parse(raw) : {};
      draft.text = value;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* studio falls back to its own draft */
    }
    navigate('/studio');
  }

  const activeTool = meta?.tools.find((item) => item.id === tool);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          AI text tools
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Optional helpers for preparing a script. Nothing here runs during speech generation — your document is
          only changed if you explicitly send a result back to the studio.
        </p>
      </div>

      {meta && !meta.configured && (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-semibold">AI tools are not configured on this deployment.</p>
          <p className="mt-1 text-xs">{meta.note}</p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card-surface flex flex-col p-5">
          <div className="flex flex-wrap gap-1.5">
            {(meta?.tools ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  tool === item.id
                    ? 'bg-brand-600 text-white shadow-glow'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {activeTool && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{activeTool.description}</p>}

          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste the Telugu, English or mixed text you want to work on…"
            className="field mt-3 min-h-[240px] flex-1 resize-y font-normal"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">{text.trim().length.toLocaleString()} characters</span>
            <button type="button" onClick={run} disabled={busy || !meta?.configured} className="btn-primary px-5 py-2.5 text-sm">
              {busy ? 'Working…' : 'Run tool'}
            </button>
          </div>
        </section>

        <section className="card-surface flex flex-col p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Result
          </h2>
          {result ? (
            <>
              <pre className="mt-3 max-h-[300px] flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:bg-white/5 dark:text-slate-200">
                {result.result}
              </pre>
              <p className="mt-2 text-[11px] text-slate-400">
                Generated by {result.provider} · {result.model}. Your original text is unchanged.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(result.result).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1600);
                    });
                  }}
                  className="btn-ghost py-2 text-xs"
                >
                  {copied ? '✓ Copied' : 'Copy result'}
                </button>
                <button type="button" onClick={() => sendToStudio(result.result)} className="btn-primary py-2 text-xs">
                  Send result to studio
                </button>
              </div>
              <details className="mt-4 border-t border-slate-200/70 pt-3 text-xs dark:border-white/10">
                <summary className="cursor-pointer font-semibold text-slate-500 dark:text-slate-400">
                  Original text
                </summary>
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-[11px] text-slate-500 dark:text-slate-400">
                  {result.original}
                </pre>
              </details>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-400">
              Pick a tool, paste text and run it. The output appears here next to your original.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
