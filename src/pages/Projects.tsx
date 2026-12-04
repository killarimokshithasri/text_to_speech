import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatDate, formatDuration, type Folder, type ProjectSummary } from '../lib/api';
import { LANGUAGES } from '../lib/lang';

export default function Projects() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [folderId, setFolderId] = useState<string | 'all' | 'favorites'>('all');
  const [newFolder, setNewFolder] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  async function load() {
    try {
      const data = await api.projects();
      setProjects(data.projects);
      setFolders(data.folders);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load projects.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    return projects.filter((project) => {
      if (folderId === 'favorites' && !project.favorite) return false;
      if (folderId !== 'all' && folderId !== 'favorites' && project.folderId !== folderId) return false;
      if (query && !`${project.title} ${project.preview}`.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [projects, folderId, query]);

  async function toggleFavorite(project: ProjectSummary) {
    setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, favorite: !p.favorite } : p)));
    try {
      await api.updateProject(project.id, { favorite: !project.favorite });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the project.');
      void load();
    }
  }

  async function remove(project: ProjectSummary) {
    if (!window.confirm(`Delete “${project.title}”? This also removes its generated audio.`)) return;
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    try {
      await api.deleteProject(project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the project.');
      void load();
    }
  }

  async function createFolder() {
    const name = newFolder.trim();
    if (!name) return;
    setCreating(true);
    try {
      const data = await api.createFolder(name);
      setFolders((prev) => [...prev, data.folder]);
      setNewFolder('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the folder.');
    } finally {
      setCreating(false);
    }
  }

  async function removeFolder(folder: Folder) {
    if (!window.confirm(`Delete folder “${folder.name}”? Projects inside stay, but become unfiled.`)) return;
    try {
      await api.deleteFolder(folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      if (folderId === folder.id) setFolderId('all');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the folder.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Projects
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Every saved script, its voice settings and its generated audio.
          </p>
        </div>
        <Link to="/studio" className="btn-primary px-5 py-2.5 text-sm">New narration</Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="card-surface p-3">
            <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Folders</p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setFolderId('all')}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                  folderId === 'all'
                    ? 'bg-brand-500/10 text-brand-700 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                }`}
              >
                All projects <span className="text-xs text-slate-400">{projects.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setFolderId('favorites')}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                  folderId === 'favorites'
                    ? 'bg-brand-500/10 text-brand-700 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                }`}
              >
                Favorites <span className="text-xs text-slate-400">{projects.filter((p) => p.favorite).length}</span>
              </button>
              {folders.map((folder) => (
                <div key={folder.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFolderId(folder.id)}
                    className={`flex flex-1 items-center justify-between rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                      folderId === folder.id
                        ? 'bg-brand-500/10 text-brand-700 dark:text-cyan-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{folder.name}</span>
                    <span className="text-xs text-slate-400">
                      {projects.filter((p) => p.folderId === folder.id).length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFolder(folder)}
                    aria-label={`Delete folder ${folder.name}`}
                    className="opacity-0 transition group-hover:opacity-100 text-slate-400 hover:text-rose-500"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-1 border-t border-slate-200/70 pt-3 dark:border-white/10">
              <input
                value={newFolder}
                onChange={(event) => setNewFolder(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void createFolder();
                }}
                placeholder="New folder"
                className="field field-dark flex-1 px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={createFolder}
                disabled={creating || !newFolder.trim()}
                className="rounded-lg bg-brand-500/15 px-2.5 text-xs font-bold text-brand-700 disabled:opacity-40 dark:text-cyan-300"
              >
                +
              </button>
            </div>
          </div>
        </aside>

        <div className="space-y-4">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search projects by title or text…"
            className="field field-dark"
          />

          {loading ? (
            <p className="text-sm text-slate-400">Loading projects…</p>
          ) : filtered.length === 0 ? (
            <div className="card-surface p-10 text-center">
              <p className="font-display text-lg font-bold text-slate-900 dark:text-white">No projects here yet</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                Generate audio in the studio or save a draft — it will appear in this list with its voice and duration.
              </p>
              <Link to="/studio" className="btn-primary mt-5 px-5 py-2.5 text-sm">Open the studio</Link>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filtered.map((project) => (
                <article key={project.id} className="card-surface flex flex-col p-4 transition hover:-translate-y-0.5 hover:shadow-glow">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => navigate(`/projects/${project.id}`)} className="min-w-0 flex-1 text-left">
                      <h2 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                        {project.title}
                      </h2>
                      <p className="mt-0.5 text-[11px] text-slate-400">{formatDate(project.createdAt)}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(project)}
                      aria-label={project.favorite ? 'Remove from favorites' : 'Add to favorites'}
                      className={project.favorite ? 'text-amber-400' : 'text-slate-300 hover:text-amber-400 dark:text-slate-600'}
                    >
                      ★
                    </button>
                  </div>

                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {project.preview || 'No text saved.'}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {project.languages.map((lang) => (
                      <span
                        key={lang}
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-white/10 dark:text-slate-300"
                      >
                        {LANGUAGES[lang]?.label ?? lang}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-3 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                    <span>
                      {project.audio ? formatDuration(project.audio.durationSec) : 'no audio'} ·{' '}
                      {project.characters.toLocaleString()} chars
                    </span>
                    <div className="flex items-center gap-2">
                      <Link to={`/projects/${project.id}`} className="font-semibold text-brand-600 hover:underline dark:text-cyan-300">
                        Open
                      </Link>
                      <button type="button" onClick={() => remove(project)} className="text-rose-500 hover:underline">
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
