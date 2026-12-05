import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../App';
import AudioPlayer from '../components/AudioPlayer';
import {
  api,
  downloadUrl,
  formatDuration,
  previewUrl,
  ApiError,
  type JobView,
  type Library,
  type Voice,
  type VoiceSettings,
  type VoiceStyle,
} from '../lib/api';
import {
  detectLanguages,
  estimateDurationSeconds,
  textStats,
  toMixedLines,
  langLabel,
  type LangCode,
} from '../lib/lang';

const DRAFT_KEY = 'vm-draft-v1';

const SAMPLE = `నమస్కారం అందరికీ! Welcome to our English learning platform. ఈరోజు మనం కొత్త విషయాలు నేర్చుకోబోతున్నాం.

మన college లో today examination ఉంది. So please bring your ID card and arrive by 9:30 AM.

VOICE MASTER AI తో మీరు Telugu, English మరియు Teluglish text ని సులభంగా audio గా మార్చవచ్చు.`;

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const PITCH_LABEL: Record<VoiceSettings['pitch'], string> = { low: 'Low', normal: 'Normal', high: 'High' };
const PAUSE_LABEL: Record<VoiceSettings['pause'], string> = { short: 'Short', normal: 'Normal', long: 'Long' };

interface Draft {
  text: string;
  title: string;
  settings: VoiceSettings;
  usePronunciation: boolean;
}

function defaultSettings(): VoiceSettings {
  return {
    primaryVoiceId: '',
    languageVoices: {},
    speed: 1,
    pitch: 'normal',
    volume: 1,
    pause: 'normal',
    style: 'natural',
    normalize: true,
  };
}

export default function Studio() {
  const { quota, setQuota, user } = useSession();
  const navigate = useNavigate();
  const [library, setLibrary] = useState<Library | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'single' | 'bilingual'>('single');
  const [teluguText, setTeluguText] = useState('');
  const [englishText, setEnglishText] = useState('');
  const [teluguVoiceId, setTeluguVoiceId] = useState('');
  const [englishVoiceId, setEnglishVoiceId] = useState('');
  const [title, setTitle] = useState('');
  const [settings, setSettings] = useState<VoiceSettings>(defaultSettings);
  const [usePronunciation, setUsePronunciation] = useState(true);
  const [pronunciationCount, setPronunciationCount] = useState<number | null>(null);
  const [job, setJob] = useState<JobView | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lastText, setLastText] = useState<{ single: string; te: string; en: string; title: string } | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewAudio = useRef<HTMLAudioElement | null>(null);
  const pollTimer = useRef<number | null>(null);

  const bilingualText = useMemo(
    () => [teluguText.trim(), englishText.trim()].filter(Boolean).join('\n\n'),
    [teluguText, englishText],
  );
  const activeText = mode === 'bilingual' ? bilingualText : text;

  const detection = useMemo(() => detectLanguages(activeText), [activeText]);
  const stats = useMemo(() => textStats(activeText), [activeText]);
  const estimate = useMemo(() => estimateDurationSeconds(activeText, settings.speed), [activeText, settings.speed]);

  // ---------- load provider library ----------
  useEffect(() => {
    let cancelled = false;
    api
      .library()
      .then((data) => {
        if (cancelled) return;
        setLibrary(data);
        setLibraryError(null);
        setTeluguVoiceId(
          (prev) => prev || (data.voices.find((voice) => voice.languages.includes('te'))?.id ?? ''),
        );
        setEnglishVoiceId(
          (prev) => prev || (data.voices.find((voice) => voice.languages.includes('en'))?.id ?? ''),
        );
        setSettings((prev) => {
          if (prev.primaryVoiceId) return prev;
          const preferred =
            data.voices.find((voice) => voice.lang === 'te' && voice.languages.includes('en')) ??
            data.voices.find((voice) => voice.lang === 'te') ??
            data.voices[0];
          return preferred ? { ...prev, primaryVoiceId: preferred.id } : prev;
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLibraryError(err instanceof Error ? err.message : 'Could not load voices');
      });
    api
      .pronunciations()
      .then((data) => setPronunciationCount(data.entries.length))
      .catch(() => setPronunciationCount(null));
    return () => {
      cancelled = true;
    };
  }, []);

  // ---------- restore draft ----------
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<Draft>;
      if (draft.text) setText(draft.text);
      if (draft.title) setTitle(draft.title);
      if (draft.usePronunciation !== undefined) setUsePronunciation(draft.usePronunciation);
      if (draft.settings) setSettings((prev) => ({ ...prev, ...draft.settings, primaryVoiceId: draft.settings?.primaryVoiceId || prev.primaryVoiceId }));
    } catch {
      /* ignore corrupt drafts */
    }
  }, []);

  // ---------- autosave draft ----------
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ text, title, settings, usePronunciation }));
      } catch {
        /* storage full — drafts are a convenience only */
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [text, title, settings, usePronunciation]);

  // ---------- poll job ----------
  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      window.clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const poll = useCallback(
    async (jobId: string) => {
      try {
        const data = await api.job(jobId);
        setJob(data.job);
        if (data.job.status === 'completed') {
          stopPolling();
          setGenerating(false);
          setNotice('Audio ready. Listen, then download in MP3, WAV or M4A.');
        } else if (data.job.status === 'failed' || data.job.status === 'cancelled') {
          stopPolling();
          setGenerating(false);
          if (data.job.status === 'failed') {
            setError(data.job.error || 'Generation failed. You can retry the failed chunks.');
          }
        }
      } catch (err) {
        stopPolling();
        setGenerating(false);
        setError(err instanceof Error ? err.message : 'Lost connection to the generation job.');
      }
    },
    [stopPolling],
  );

  const startPolling = useCallback(
    (jobId: string) => {
      stopPolling();
      void poll(jobId);
      pollTimer.current = window.setInterval(() => void poll(jobId), 900);
    },
    [poll, stopPolling],
  );

  useEffect(() => stopPolling, [stopPolling]);

  // ---------- derived voice groups ----------
  const groups = useMemo(() => {
    const voices = library?.voices ?? [];
    const bilingual = voices.filter((voice) => voice.languages.includes('te') && voice.languages.includes('en'));
    const bilingualIds = new Set(bilingual.map((voice) => voice.id));
    const telugu = voices.filter((voice) => voice.lang === 'te' && !bilingualIds.has(voice.id));
    const english = voices.filter((voice) => voice.lang === 'en' && !bilingualIds.has(voice.id));
    const others = voices.filter(
      (voice) => !bilingualIds.has(voice.id) && voice.lang !== 'te' && voice.lang !== 'en',
    );
    return [
      { key: 'mixed', label: 'Mixed Telugu + English', hint: 'One voice speaks both languages', voices: bilingual },
      { key: 'te', label: 'Telugu', hint: 'తెలుగు వాయిస్‌లు', voices: telugu },
      { key: 'en', label: 'English', hint: 'English voices', voices: english },
      { key: 'other', label: 'Other Indian languages', hint: 'Hindi · Tamil · Kannada · Malayalam', voices: others },
    ].filter((group) => group.voices.length > 0);
  }, [library]);

  const teluguVoices = useMemo(
    () => (library?.voices ?? []).filter((voice) => voice.languages.includes('te')),
    [library],
  );
  const englishVoices = useMemo(
    () => (library?.voices ?? []).filter((voice) => voice.languages.includes('en')),
    [library],
  );

  const primaryVoice = useMemo(
    () => library?.voices.find((voice) => voice.id === settings.primaryVoiceId) ?? null,
    [library, settings.primaryVoiceId],
  );

  const charLimit = quota?.charsPerGeneration ?? 5000;
  const overLimit = stats.characters > charLimit;

  const missingVoices = useMemo(() => {
    const available = new Set((library?.voices ?? []).flatMap((voice) => voice.languages));
    return detection.languages.filter((lang) => !available.has(lang));
  }, [detection.languages, library]);

  // ---------- actions ----------
  function patchSettings(patch: Partial<VoiceSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
  }

  async function handleGenerate() {
    const sourceText = mode === 'bilingual' ? bilingualText : text;
    if (!sourceText.trim()) {
      setError(
        mode === 'bilingual'
          ? 'Add Telugu text, English text, or both before generating audio.'
          : 'Add some text before generating audio.',
      );
      return;
    }
    if (overLimit) {
      setError(`This text is ${stats.characters.toLocaleString()} characters. Your plan allows ${charLimit.toLocaleString()} per generation.`);
      return;
    }
    if (mode === 'single' && !settings.primaryVoiceId) {
      setError('Select a voice first.');
      return;
    }
    setError(null);
    setNotice(null);
    setGenerating(true);
    setJob(null);
    const parts: Array<{ text: string; lang: 'te' | 'en'; voiceId?: string }> = [];
    if (mode === 'bilingual') {
      if (teluguText.trim()) {
        parts.push({ text: teluguText.trim(), lang: 'te', voiceId: teluguVoiceId || undefined });
      }
      if (englishText.trim()) {
        parts.push({ text: englishText.trim(), lang: 'en', voiceId: englishVoiceId || undefined });
      }
    }
    const generateParts = parts.length ? parts : undefined;
    const generateSettings =
      mode === 'bilingual'
        ? {
            ...settings,
            primaryVoiceId: teluguVoiceId || englishVoiceId || settings.primaryVoiceId,
            forceLanguageVoices: true,
          }
        : settings;
    try {
      const data = await api.generate({
        text: sourceText,
        parts: generateParts,
        title: title.trim() || undefined,
        settings: generateSettings,
        usePronunciation,
      });
      setJob(data.job);
      setQuota(data.quota);
      startPolling(data.job.id);
    } catch (err) {
      setGenerating(false);
      setError(err instanceof ApiError ? err.message : 'Could not start generation.');
    }
  }

  async function handleRetry() {
    if (!job) return;
    setError(null);
    setGenerating(true);
    try {
      const data = await api.retryJob(job.id);
      setJob(data.job);
      startPolling(data.job.id);
    } catch (err) {
      setGenerating(false);
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  }

  async function handleCancel() {
    if (!job) return;
    try {
      const data = await api.cancelJob(job.id);
      setJob(data.job);
      stopPolling();
      setGenerating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel the job.');
    }
  }

  async function handleSaveProject() {
    if (!activeText.trim()) {
      setError('There is nothing to save yet.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await api.createProject({
        title: title.trim() || undefined,
        text: activeText,
        settings,
      });
      navigate(`/projects/${data.project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the project.');
    } finally {
      setSaving(false);
    }
  }

  function handleImport(file: File | undefined) {
    if (!file) return;
    if (file.size > 2_000_000) {
      setError('That file is larger than 2 MB. Please split it into smaller documents.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result ?? ''));
      if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
      setError(null);
    };
    reader.readAsText(file);
  }

  /**
   * Clear the editor for the next script immediately, without touching the
   * chosen voice, language and audio settings. The outgoing text is kept so a
   * mis-click never loses work.
   */
  function startNewText() {
    if (text.trim() || teluguText.trim() || englishText.trim() || title.trim()) {
      setLastText({ single: text, te: teluguText, en: englishText, title });
    }
    stopPolling();
    setGenerating(false);
    setText('');
    setTeluguText('');
    setEnglishText('');
    setTitle('');
    setJob(null);
    setError(null);
    setNotice('Ready for the next text — paste or type it, then press Generate audio.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function restoreLastText() {
    if (!lastText) return;
    setText(lastText.single);
    setTeluguText(lastText.te);
    setEnglishText(lastText.en);
    setTitle(lastText.title);
    setLastText(null);
    setNotice('Previous text restored.');
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Clipboard access was blocked by the browser.');
    }
  }

  function playPreview(voice: Voice) {
    if (previewAudio.current) {
      previewAudio.current.pause();
      previewAudio.current = null;
    }
    if (previewingId === voice.id) {
      setPreviewingId(null);
      return;
    }
    const audio = new Audio(previewUrl(voice.id));
    previewAudio.current = audio;
    setPreviewingId(voice.id);
    audio.onended = () => setPreviewingId(null);
    audio.onerror = () => {
      setPreviewingId(null);
      setError('Voice preview could not be played. Generation may still work.');
    };
    void audio.play().catch(() => {
      setPreviewingId(null);
      setError('Your browser blocked the preview. Press play again.');
    });
  }

  const jobRunning = job && (job.status === 'queued' || job.status === 'running');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Voice Studio
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Telugu, English and mixed Teluglish — segmented automatically, spoken naturally.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-slate-200 bg-white/70 px-3 py-1.5 font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
            Engine: {library?.provider.label ?? '…'}
          </span>
          {library?.provider && (
            <span className="hidden rounded-full bg-brand-500/10 px-3 py-1.5 font-semibold text-brand-700 sm:inline dark:text-cyan-300">
              {library.provider.capabilities.mixedInOneRequest ? 'Bilingual in one request' : 'Language-aware segments'}
            </span>
          )}
        </div>
      </div>

      {libraryError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          Voices could not be loaded: {libraryError}
        </div>
      )}

      {library && (
        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/80 px-4 py-3 text-xs text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200">
          <strong className="font-semibold">Engine quality:</strong> {library.provider.qualityNote}
          {!library.providers.find((p) => p.id === library.provider.id)?.configured && ' Add a provider API key to unlock neural voices.'}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        {/* ---------------- editor ---------------- */}
        <section className="space-y-4">
          <div className="card-surface overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 px-4 py-3 dark:border-white/10">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Untitled narration"
                className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-1 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0 dark:text-white"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,text/plain"
                  className="hidden"
                  onChange={(event) => {
                    handleImport(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                <button type="button" onClick={() => fileRef.current?.click()} className="toolbar-btn">
                  Import TXT
                </button>
                <button type="button" onClick={() => setText(SAMPLE)} className="toolbar-btn">
                  Sample
                </button>
                <button type="button" onClick={copyText} className="toolbar-btn">
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" onClick={startNewText} className="toolbar-btn" title="Start another text right away">
                  New text
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setText('');
                    setTeluguText('');
                    setEnglishText('');
                    setJob(null);
                    setNotice(null);
                    setError(null);
                  }}
                  className="toolbar-btn"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/70 px-4 py-2.5 dark:border-white/10">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Input
              </span>
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  mode === 'single'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                One text (mixed)
              </button>
              <button
                type="button"
                onClick={() => setMode('bilingual')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  mode === 'bilingual'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                తెలుగు + English boxes
              </button>
            </div>

            {mode === 'single' ? (
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="ఇక్కడ మీ text రాయండి… / Type or paste your Telugu, English or mixed text here."
                spellCheck={false}
                className="h-[320px] w-full resize-y bg-transparent px-5 py-4 text-[15px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 sm:h-[380px] dark:text-slate-100"
              />
            ) : (
              <div className="grid gap-3 p-4">
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      తెలుగు text · Telugu voice
                    </span>
                    <select
                      value={teluguVoiceId}
                      onChange={(event) => setTeluguVoiceId(event.target.value)}
                      className="field w-auto max-w-[220px] py-1 text-[11px]"
                    >
                      <option value="">Auto Telugu voice</option>
                      {teluguVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.displayName} · {voice.accent}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={teluguText}
                    onChange={(event) => setTeluguText(event.target.value)}
                    placeholder="ఇక్కడ తెలుగు text రాయండి… ఉదా: నమస్కారం అందరికీ! ఈరోజు మనం కొత్త విషయాలు నేర్చుకోబోతున్నాం."
                    spellCheck={false}
                    className="h-[150px] w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    {teluguText.length.toLocaleString()} characters · spoken by the Telugu voice
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      English text · English voice
                    </span>
                    <select
                      value={englishVoiceId}
                      onChange={(event) => setEnglishVoiceId(event.target.value)}
                      className="field w-auto max-w-[220px] py-1 text-[11px]"
                    >
                      <option value="">Auto English voice</option>
                      {englishVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.displayName} · {voice.accent}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={englishText}
                    onChange={(event) => setEnglishText(event.target.value)}
                    placeholder="Type the English part here. Example: Welcome to our English learning platform."
                    spellCheck={false}
                    className="h-[150px] w-full resize-y rounded-xl border border-slate-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    {englishText.length.toLocaleString()} characters · spoken by the English voice
                  </p>
                </div>

                <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:bg-white/5 dark:text-slate-400">
                  Both boxes become <strong className="font-semibold">one audio file</strong>: the Telugu part first
                  with the Telugu voice, then the English part with the English voice. Your words are never translated
                  or rewritten — only spoken. Leave a box empty to generate just one language.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/70 px-4 py-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
              <span><strong className="font-semibold text-slate-700 dark:text-slate-200">{stats.characters.toLocaleString()}</strong> chars</span>
              <span><strong className="font-semibold text-slate-700 dark:text-slate-200">{stats.words.toLocaleString()}</strong> words</span>
              <span><strong className="font-semibold text-slate-700 dark:text-slate-200">{stats.sentences.toLocaleString()}</strong> sentences</span>
              <span><strong className="font-semibold text-slate-700 dark:text-slate-200">{stats.paragraphs.toLocaleString()}</strong> paragraphs</span>
              <span className="ml-auto flex items-center gap-2">
                <span className={overLimit ? 'font-semibold text-rose-500' : ''}>
                  {stats.characters.toLocaleString()} / {charLimit.toLocaleString()} limit
                </span>
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <span
                    className={`block h-full rounded-full ${overLimit ? 'bg-rose-500' : 'bg-gradient-to-r from-brand-500 to-cyan-400'}`}
                    style={{ width: `${Math.min(100, (stats.characters / charLimit) * 100)}%` }}
                  />
                </span>
              </span>
            </div>
          </div>

          {/* language detection */}
          <div className="card-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Language detection
              </h2>
              <span className="text-xs text-slate-400">
                ~{formatDuration(estimate)} estimated at {settings.speed}x
              </span>
            </div>
            {detection.stats.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">Detection starts as soon as you type.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {detection.stats.map((stat) => (
                    <span
                      key={stat.code}
                      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                    >
                      <span className={`h-2 w-2 rounded-full ${stat.code === 'te' ? 'bg-cyan-400' : stat.code === 'en' ? 'bg-brand-500' : 'bg-amber-400'}`} />
                      {stat.label}
                      <span className="font-mono text-[11px] text-slate-400">{stat.percent}%</span>
                    </span>
                  ))}
                  {detection.isMixed && (
                    <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                      Mixed language detected
                    </span>
                  )}
                </div>

                <div className="mt-3 max-h-32 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm leading-relaxed dark:bg-white/5">
                  {toMixedLines(detection.segments).map((line, index) => (
                    <span
                      key={index}
                      className={
                        line.lang === 'te'
                          ? 'text-cyan-700 dark:text-cyan-300'
                          : line.lang === 'en'
                            ? 'text-brand-700 dark:text-brand-300'
                            : 'text-amber-700 dark:text-amber-300'
                      }
                    >
                      {line.text}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Original text is never translated or rewritten — only the speaking voice changes per segment.
                </p>

                {missingVoices.length > 0 && (
                  <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                    No voice is available for {missingVoices.map((code) => langLabel(code)).join(', ')} with the current engine.
                    Choose a provider that supports it or remove that part of the text.
                  </p>
                )}
              </>
            )}
          </div>

          {/* audio controls */}
          <div className="card-surface p-4 sm:p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Audio controls
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Speaking speed</p>
                <div className="flex flex-wrap gap-1.5">
                  {SPEEDS.map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => patchSettings({ speed })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        settings.speed === speed
                          ? 'bg-gradient-to-r from-brand-500 to-cyan-500 text-white shadow-md shadow-brand-500/25'
                          : 'border border-slate-200 text-slate-600 hover:border-brand-300 dark:border-white/10 dark:text-slate-300'
                      }`}
                    >
                      {speed}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Pitch</p>
                <div className="flex gap-1.5">
                  {(['low', 'normal', 'high'] as const).map((pitch) => (
                    <button
                      key={pitch}
                      type="button"
                      onClick={() => patchSettings({ pitch })}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        settings.pitch === pitch
                          ? 'bg-brand-500/15 text-brand-700 ring-1 ring-brand-400 dark:text-cyan-300'
                          : 'border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300'
                      }`}
                    >
                      {PITCH_LABEL[pitch]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Volume <span className="font-normal text-slate-400">{Math.round(settings.volume * 100)}%</span>
                </p>
                <input
                  type="range"
                  min={0.3}
                  max={1.6}
                  step={0.05}
                  value={settings.volume}
                  onChange={(event) => patchSettings({ volume: Number(event.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-brand-500 dark:bg-white/10"
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Pauses</p>
                <div className="flex gap-1.5">
                  {(['short', 'normal', 'long'] as const).map((pause) => (
                    <button
                      key={pause}
                      type="button"
                      onClick={() => patchSettings({ pause })}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        settings.pause === pause
                          ? 'bg-brand-500/15 text-brand-700 ring-1 ring-brand-400 dark:text-cyan-300'
                          : 'border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300'
                      }`}
                    >
                      {PAUSE_LABEL[pause]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Voice style</p>
                <div className="flex flex-wrap gap-1.5">
                  {(library?.styles ?? []).map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      title={style.description}
                      onClick={() => patchSettings({ style: style.id as VoiceStyle })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        settings.style === style.id
                          ? 'bg-gradient-to-r from-brand-500 to-cyan-500 text-white shadow-md shadow-brand-500/25'
                          : 'border border-slate-200 text-slate-600 hover:border-brand-300 dark:border-white/10 dark:text-slate-300'
                      }`}
                    >
                      {style.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-200/70 pt-4 text-xs dark:border-white/10">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={settings.normalize}
                  onChange={(event) => patchSettings({ normalize: event.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-500"
                />
                Loudness normalization
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={usePronunciation}
                  onChange={(event) => setUsePronunciation(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-500"
                />
                Apply pronunciation dictionary
                {pronunciationCount !== null && (
                  <Link to="/pronunciation" className="text-brand-600 underline-offset-2 hover:underline dark:text-cyan-300">
                    ({pronunciationCount})
                  </Link>
                )}
              </label>
            </div>
          </div>
        </section>

        {/* ---------------- voices + generate ---------------- */}
        <section className="space-y-4">
          <div className="card-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Voice
              </h2>
              <Link to="/voices" className="text-[11px] font-semibold text-brand-600 hover:underline dark:text-cyan-300">
                Full library
              </Link>
            </div>

            {!library && !libraryError && <p className="mt-3 text-sm text-slate-400">Loading voices…</p>}

            <div className="mt-3 max-h-[360px] space-y-4 overflow-y-auto pr-1">
              {groups.map((group) => (
                <div key={group.key}>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {group.label}
                  </p>
                  <p className="mb-1.5 text-[11px] text-slate-400/80">{group.hint}</p>
                  <div className="space-y-1.5">
                    {group.voices.map((voice) => {
                      const selected = settings.primaryVoiceId === voice.id;
                      return (
                        <div
                          key={voice.id}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
                            selected
                              ? 'border-brand-400 bg-brand-500/10 dark:border-brand-400/60'
                              : 'border-slate-200 hover:border-brand-300 dark:border-white/10'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => patchSettings({ primaryVoiceId: voice.id })}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                              {voice.displayName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {voice.accent} · {voice.gender} · {voice.quality}
                              {voice.languages.length > 1 ? ' · multilingual' : ''}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => playPreview(voice)}
                            title="Preview voice"
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-brand-400 hover:text-brand-600 dark:border-white/10 dark:text-slate-300"
                          >
                            {previewingId === voice.id ? (
                              <span className="text-[10px] font-bold">■</span>
                            ) : (
                              <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
                                <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z" />
                              </svg>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {primaryVoice && (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:bg-white/5 dark:text-slate-400">
                Selected <strong className="font-semibold text-slate-700 dark:text-slate-200">{primaryVoice.displayName}</strong>
                {primaryVoice.languages.length > 1
                  ? ` — speaks ${primaryVoice.languages.map((code) => langLabel(code)).join(' + ')} in a single request.`
                  : ` — speaks ${langLabel(primaryVoice.lang)}. Other languages get their own voice per segment.`}
              </p>
            )}
          </div>

          {/* per-language overrides */}
          {detection.languages.length > 1 && (
            <div className="card-surface p-4">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Per-language voice
              </h2>
              <div className="mt-3 space-y-2">
                {detection.languages.map((lang) => (
                  <label key={lang} className="flex items-center gap-2 text-xs">
                    <span className="w-20 shrink-0 font-semibold text-slate-600 dark:text-slate-300">
                      {langLabel(lang)}
                    </span>
                    <select
                      value={settings.languageVoices[lang] ?? ''}
                      onChange={(event) =>
                        patchSettings({
                          languageVoices: { ...settings.languageVoices, [lang]: event.target.value || undefined },
                        })
                      }
                      className="field field-dark flex-1 py-1.5 text-xs"
                    >
                      <option value="">Auto (primary voice)</option>
                      {(library?.voices ?? [])
                        .filter((voice) => voice.languages.includes(lang))
                        .map((voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.displayName}
                          </option>
                        ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* generate */}
          <div className="card-surface p-4 sm:p-5">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !activeText.trim() || overLimit}
              className="btn-primary w-full py-3 text-sm"
            >
              {generating ? 'Generating audio…' : 'Generate audio'}
            </button>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
              <span>
                {quota ? `${quota.remainingCharsToday.toLocaleString()} chars left today` : 'Loading quota…'}
              </span>
              <span>{quota ? `${quota.remainingGenerations} generations left` : ''}</span>
            </div>
            <button
              type="button"
              onClick={handleSaveProject}
              disabled={saving || !activeText.trim()}
              className="btn-ghost mt-2 w-full py-2.5 text-xs"
            >
              {saving ? 'Saving…' : 'Save draft to projects'}
            </button>
            <p className="mt-2 text-center text-[11px] text-slate-400">
              Drafts autosave in this browser{user ? ` · signed in as ${user.email}` : ''}
            </p>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              {error}
            </div>
          )}
          {notice && !error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <span>{notice}</span>
              {lastText && (
                <button type="button" onClick={restoreLastText} className="text-xs font-semibold underline underline-offset-2">
                  Restore previous text
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {/* ---------------- progress + player ---------------- */}
      {job && (
        <section className="space-y-4">
          <div className="card-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {job.status === 'completed' ? 'Generation complete' : jobRunning ? 'Generating audio' : `Job ${job.status}`}
              </h2>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {job.completedChunks}/{job.totalChunks} chunks · {Math.min(100, Math.round(job.progress))}%
              </span>
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-500 via-blue-500 to-cyan-400 transition-all duration-500"
                style={{ width: `${Math.max(3, Math.min(100, Math.round(job.progress)))}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{job.characters.toLocaleString()} characters</span>
              <span>{job.providerLabel}</span>
              <span>{job.voiceLabel}</span>
              {job.remainingChunks > 0 && <span>{job.remainingChunks} remaining</span>}
              {job.failedChunks > 0 && (
                <span className="font-semibold text-rose-500">{job.failedChunks} failed</span>
              )}
              {typeof job.appliedPronunciation === 'number' && job.appliedPronunciation > 0 && (
                <span>{job.appliedPronunciation} pronunciation rules applied</span>
              )}
            </div>

            {job.warnings.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                {job.warnings.slice(0, 4).map((warning, index) => (
                  <li key={index}>• {warning}</li>
                ))}
              </ul>
            )}

            <div className="mt-3 max-h-40 space-y-1 overflow-y-auto text-[11px]">
              {job.chunks.map((chunk) => (
                <div key={chunk.index} className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      chunk.status === 'done'
                        ? 'bg-emerald-400'
                        : chunk.status === 'failed'
                          ? 'bg-rose-500'
                          : chunk.status === 'rendering'
                            ? 'animate-pulse bg-amber-400'
                            : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  />
                  <span className="w-14 shrink-0 tabular-nums">#{chunk.index + 1}</span>
                  <span className="w-16 shrink-0">{chunk.chars} chars</span>
                  <span className="w-20 shrink-0 uppercase">{chunk.status}</span>
                  <span className="truncate">{chunk.error ?? chunk.preview}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(job.status === 'failed' || job.failedChunks > 0) && (
                <button type="button" onClick={handleRetry} disabled={generating} className="btn-primary py-2 text-xs">
                  Retry failed chunks
                </button>
              )}
              {jobRunning && (
                <button type="button" onClick={handleCancel} className="btn-ghost py-2 text-xs">
                  Cancel
                </button>
              )}
              {job.status === 'completed' && (
                <button type="button" onClick={startNewText} className="btn-primary py-2 text-xs">
                  New text
                </button>
              )}
              {job.status === 'completed' && job.projectId && (
                <Link to={`/projects/${job.projectId}`} className="btn-ghost py-2 text-xs">
                  Open project
                </Link>
              )}
            </div>
          </div>

          {job.status === 'completed' && job.audio && (
            <AudioPlayer
              audioId={job.audio.id}
              title={job.title}
              durationSec={job.audio.durationSec}
              formats={job.audio.formats}
              voiceLabel={job.voiceLabel}
              onRegenerate={handleGenerate}
            />
          )}

          {job.status === 'completed' && job.audio && (
            <div className="card-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                  Download audio
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {formatDuration(job.audio.durationSec)} · {(job.audio.sampleRate / 1000).toFixed(1)} kHz
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {job.audio.formats.map((format) => (
                  <a
                    key={format}
                    href={downloadUrl(job.audio!.id, format)}
                    className="btn-primary px-4 py-2.5 text-xs"
                  >
                    Download {format.toUpperCase()}
                  </a>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Saved as “{job.title}”. MP3 plays everywhere, WAV is uncompressed, M4A is the smallest file.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
