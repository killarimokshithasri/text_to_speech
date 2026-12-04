import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import AudioPlayer from '../components/AudioPlayer';
import {
  api,
  formatDate,
  formatDuration,
  type Folder,
  type ProjectSummary,
  type VoiceSettings,
} from '../lib/api';
import { detectLanguages, LANGUAGES } from '../lib/lang';

const DRAFT_KEY = 'vm-draft-v1';

type Detail = {
  project: ProjectSummary & { text: string; settings: VoiceSettings };
  audios: Array<{
    id: string;
    title: string;
    durationSec: number;
    characters: number;
    voiceLabel: string;
    createdAt: string;
    formats: string[];
    sampleRate: number;
  }>;
  jobs: Array<{ id: string; status: string; progress: number; createdAt: string; error?: string }>;
};

export default function ProjectDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [showOriginal, setShowOriginal] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.project(id), api.projects()])
      .then(([data, list]) => {
        if (cancelled) return;
        setDetail(data as Detail);
        setTitle(data.project.title);
        setFolders(list.folders);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this project.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function save(patch: Record<string, unknown>) {
    if (!detail) return;
    setSaving(true);
    try {
      const data = await api.updateProject(detail.project.id, patch);
      setDetail({ ...detail, project: { ...detail.project, ...data.project } });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the change.');
    } finally {
      setSaving(false);
    }
  }

  function openInStudio() {
    if (!detail) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          text: detail.project.text,
          title: detail.project.title,
          settings: detail.project.settings,
          usePronunciation: true,
        }),
      );
    } catch {
      /* studio will start from its own draft */
    }
    navigate('/studio');
  }

  async function remove() {
    if (!detail) return;
    if (!window.confirm(`Delete “${detail.project.title}” and its audio?`)) return;
    try {
      await api.deleteProject(detail.project.id);
      navigate('/projects');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the project.');
    }
  }

  if (loading) return <p className="text-sm text-slate-400">Loading project…</p>;

  if (error && !detail) {
    return (
      <div className="card-surface mx-auto mt-8 max-w-lg p-8 text-center">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">Project unavailable</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{error}</p>
        <Link to="/projects" className="btn-ghost mt-5 inline-flex">Back to projects</Link>
      </div>
    );
  }

  if (!detail) return null;

  const { project, audios, jobs } = detail;
  const detection = detectLanguages(project.text);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link to="/projects" className="text-xs font-semibold text-slate-400 hover:text-brand-600 dark:hover:text-cyan-300">
            ← Projects
          </Link>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => {
              if (title.trim() && title !== project.title) void save({ title: title.trim() });
            }}
            className="mt-1 w-full bg-transparent font-display text-2xl font-extrabold tracking-tight text-slate-900 outline-none sm:text-3xl dark:text-white"
          />
          <p className="mt-1 text-xs text-slate-400">
            Created {formatDate(project.createdAt)} · updated {formatDate(project.updatedAt)} ·{' '}
            {project.characters.toLocaleString()} characters
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void save({ favorite: !project.favorite })}
            className={`btn-ghost py-2 text-xs ${project.favorite ? 'text-amber-500' : ''}`}
          >
            {project.favorite ? '★ Favorited' : '☆ Favorite'}
          </button>
          <button type="button" onClick={openInStudio} className="btn-primary py-2 text-xs">
            Regenerate in studio
          </button>
          <button type="button" onClick={remove} className="btn-ghost py-2 text-xs text-rose-600 dark:text-rose-300">
            Delete
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {audios.length > 0 ? (
            audios.map((audio, index) => (
              <AudioPlayer
                key={audio.id}
                audioId={audio.id}
                title={index === 0 ? audio.title : `${audio.title} (take ${audios.length - index})`}
                durationSec={audio.durationSec}
                formats={audio.formats}
                voiceLabel={audio.voiceLabel}
                onRegenerate={openInStudio}
              />
            ))
          ) : (
            <div className="card-surface p-8 text-center">
              <p className="font-display text-lg font-bold text-slate-900 dark:text-white">No audio generated yet</p>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Open this project in the studio to choose a voice and generate narration.
              </p>
              <button type="button" onClick={openInStudio} className="btn-primary mt-4 px-5 py-2.5 text-sm">
                Open in studio
              </button>
            </div>
          )}

          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Document
              </h2>
              <button
                type="button"
                onClick={() => setShowOriginal((value) => !value)}
                className="text-[11px] font-semibold text-brand-600 dark:text-cyan-300"
              >
                {showOriginal ? 'Show language segments' : 'Show original text'}
              </button>
            </div>

            {showOriginal ? (
              <pre className="mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:bg-white/5 dark:text-slate-200">
                {project.text}
              </pre>
            ) : (
              <div className="mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-relaxed dark:bg-white/5">
                {detection.segments.map((segment, index) => (
                  <span
                    key={index}
                    className={
                      segment.lang === 'te'
                        ? 'text-cyan-700 dark:text-cyan-300'
                        : segment.lang === 'en'
                          ? 'text-brand-700 dark:text-brand-300'
                          : 'text-amber-700 dark:text-amber-300'
                    }
                  >
                    {segment.text}
                  </span>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400">
              The stored document is never rewritten — pronunciation rules apply only while synthesizing.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Voice settings
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              {[
                ['Voice', project.voiceLabel ?? 'not set'],
                ['Speed', `${project.settings.speed}x`],
                ['Pitch', project.settings.pitch],
                ['Pauses', project.settings.pause],
                ['Style', project.settings.style],
                ['Normalization', project.settings.normalize ? 'on' : 'off'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-semibold text-slate-800 dark:text-slate-100">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {detection.languages.map((lang) => (
                <span
                  key={lang}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-white/10 dark:text-slate-300"
                >
                  {LANGUAGES[lang]?.label ?? lang}
                </span>
              ))}
            </div>
          </div>

          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Folder
            </h2>
            <select
              value={project.folderId ?? ''}
              onChange={(event) => void save({ folderId: event.target.value || null })}
              disabled={saving}
              className="field field-dark mt-2 text-xs"
            >
              <option value="">No folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>{folder.name}</option>
              ))}
            </select>
          </div>

          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Generation history
            </h2>
            {jobs.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">No jobs recorded.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {jobs.map((job) => (
                  <li key={job.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">{formatDate(job.createdAt)}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        job.status === 'completed'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                          : job.status === 'failed'
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                            : 'bg-amber-500/10 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {job.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {audios[0] && (
              <p className="mt-3 border-t border-slate-200/70 pt-3 text-[11px] text-slate-400 dark:border-white/10">
                Latest audio: {formatDuration(audios[0].durationSec)} · {audios[0].sampleRate / 1000} kHz
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
