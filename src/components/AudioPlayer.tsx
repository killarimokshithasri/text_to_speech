import { useEffect, useRef, useState } from 'react';
import { audioUrl, downloadUrl, formatDuration } from '../lib/api';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function AudioPlayer({
  audioId,
  title,
  durationSec,
  formats,
  voiceLabel,
  onRegenerate,
}: {
  audioId: string;
  title: string;
  durationSec: number;
  formats: string[];
  voiceLabel?: string;
  onRegenerate?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const src = audioUrl(audioId, formats.includes('mp3') ? 'mp3' : formats[0] || 'mp3');

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(durationSec || 0);
    setError(null);
  }, [audioId, durationSec]);

  useEffect(() => {
    const element = audioRef.current;
    if (element) element.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    const element = audioRef.current;
    if (element) element.volume = volume;
  }, [volume]);

  function toggle() {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) {
      void element.play().catch(() => setError('Playback was blocked by the browser. Press play again.'));
    } else {
      element.pause();
    }
  }

  function stop() {
    const element = audioRef.current;
    if (!element) return;
    element.pause();
    element.currentTime = 0;
    setCurrent(0);
  }

  function restart() {
    const element = audioRef.current;
    if (!element) return;
    element.currentTime = 0;
    void element.play();
  }

  const progress = duration > 0 ? (current / duration) * 100 : 0;

  return (
    <section className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 px-5 py-4 dark:border-white/10">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-cyan-300">
            Generated audio
          </p>
          <h2 className="truncate font-display text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {voiceLabel ? `${voiceLabel} · ` : ''}
            {formatDuration(duration)} · {formats.join(' / ').toUpperCase()}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {formats.map((format) => (
            <a
              key={format}
              href={downloadUrl(audioId, format)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand-400 hover:text-brand-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:text-cyan-300"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 19h16" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {format.toUpperCase()}
            </a>
          ))}
        </div>
      </div>

      <div className="px-5 py-5">
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            if (Number.isFinite(value) && value > 0) setDuration(value);
          }}
          onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onEnded={() => {
            setPlaying(false);
            if (repeat) {
              const element = audioRef.current;
              if (element) {
                element.currentTime = 0;
                void element.play();
              }
            }
          }}
          onError={() => setError('This audio could not be loaded. Try regenerating it.')}
        />

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? 'Pause' : 'Play'}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 via-blue-500 to-cyan-400 text-white shadow-lg shadow-brand-500/30 transition hover:brightness-110"
          >
            {playing ? (
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 h-5 w-5">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z" />
              </svg>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.05}
              value={Math.min(current, duration || 0)}
              onChange={(event) => {
                const element = audioRef.current;
                const next = Number(event.target.value);
                if (element) element.currentTime = next;
                setCurrent(next);
              }}
              aria-label="Seek"
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-brand-500 dark:bg-white/15"
              style={{
                background: `linear-gradient(to right, #7a4dff 0%, #22d3ee ${progress}%, rgba(148,163,184,0.25) ${progress}%, rgba(148,163,184,0.25) 100%)`,
              }}
            />
            <div className="mt-1.5 flex items-center justify-between text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
              <span>{formatDuration(current)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={stop}
              title="Stop"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
            </button>
            <button
              type="button"
              onClick={restart}
              title="Restart"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setRepeat((value) => !value)}
              title="Repeat"
              className={`grid h-9 w-9 place-items-center rounded-lg transition ${
                repeat
                  ? 'bg-brand-500/15 text-brand-600 dark:text-cyan-300'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                <path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4m14-3v2a4 4 0 0 1-4 4H3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            Speed
            <select
              value={rate}
              onChange={(event) => setRate(Number(event.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
            >
              {SPEEDS.map((speed) => (
                <option key={speed} value={speed}>{speed}x</option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[140px] flex-1 items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            Volume
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="Volume"
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-brand-500 dark:bg-white/15"
            />
          </label>
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-brand-400 hover:text-brand-600 dark:border-white/15 dark:text-slate-300 dark:hover:text-cyan-300"
            >
              Regenerate
            </button>
          )}
          {buffering && <span className="text-xs text-slate-400">Buffering…</span>}
        </div>

        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
      </div>
    </section>
  );
}
