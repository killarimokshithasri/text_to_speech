import { useEffect, useState } from 'react';
import { api, formatDate } from '../lib/api';

type Tab = 'overview' | 'users' | 'jobs' | 'settings';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'settings', label: 'Limits & languages' },
];

const LIMIT_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'freeCharsPerGeneration', label: 'Free · chars / generation' },
  { key: 'freeDailyChars', label: 'Free · chars / day' },
  { key: 'freeDailyGenerations', label: 'Free · generations / day' },
  { key: 'premiumCharsPerGeneration', label: 'Premium · chars / generation' },
  { key: 'premiumDailyChars', label: 'Premium · chars / day' },
  { key: 'premiumDailyGenerations', label: 'Premium · generations / day' },
  { key: 'guestCharsPerGeneration', label: 'Guest · chars / generation' },
  { key: 'guestDailyChars', label: 'Guest · chars / day' },
  { key: 'guestDailyGenerations', label: 'Guest · generations / day' },
];

export default function Admin() {
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [announcement, setAnnouncement] = useState({ title: '', body: '' });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    try {
      const [o, u, j, s] = await Promise.all([
        api.adminOverview(),
        api.adminUsers(),
        api.adminJobs(),
        api.adminSettings(),
      ]);
      setOverview(o);
      setUsers(u.users);
      setJobs(j.jobs);
      setSettings(s.settings);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the admin console.');
    }
  }

  async function updateUser(id: string, patch: Record<string, unknown>) {
    try {
      await api.adminUpdateUser(id, patch);
      await refresh();
      setSaved('User updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the user.');
    }
  }

  async function removeUser(id: string) {
    if (!window.confirm('Delete this user and all of their projects and audio?')) return;
    try {
      await api.adminDeleteUser(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the user.');
    }
  }

  async function saveSettings(patch: Record<string, unknown>) {
    setBusy(true);
    try {
      const data = await api.adminUpdateSettings(patch);
      setSettings(data.settings);
      setSaved('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }

  async function postAnnouncement() {
    if (!announcement.title.trim()) return;
    try {
      await api.adminAnnouncement(announcement);
      setAnnouncement({ title: '', body: '' });
      setSaved('Announcement published.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the announcement.');
    }
  }

  const totals = overview?.totals ?? {};
  const peak = Math.max(1, ...((overview?.series ?? []) as Array<{ characters: number }>).map((d) => d.characters));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Admin console
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Users, usage, provider configuration and platform limits.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} className="btn-ghost py-2 text-xs">
          Refresh
        </button>
      </div>

      {(error || saved) && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm ${
            error
              ? 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
          }`}
        >
          {error ?? saved}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-brand-600 text-white shadow-glow'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Users', totals.users ?? 0],
              ['Guests', totals.guests ?? 0],
              ['Projects', totals.projects ?? 0],
              ['Audio files', totals.audio ?? 0],
              ['Characters spoken', (totals.charactersAllTime ?? 0).toLocaleString()],
              ['Audio minutes', totals.audioMinutes ?? 0],
              ['Failed jobs', totals.failedJobs ?? 0],
              ['Storage', `${((totals.storageBytes ?? 0) / 1024 / 1024).toFixed(1)} MB`],
            ].map(([label, value]) => (
              <div key={String(label)} className="card-surface px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
                <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">{value}</p>
              </div>
            ))}
          </div>

          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Characters per day (14 days)
            </h2>
            <div className="mt-4 flex h-32 items-end gap-1.5">
              {((overview?.series ?? []) as Array<{ date: string; characters: number }>).map((day) => (
                <div key={day.date} className="group flex flex-1 flex-col items-center justify-end gap-1">
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-brand-600 to-cyan-400"
                    style={{ height: `${Math.max(3, (day.characters / peak) * 100)}%` }}
                    title={`${day.date}: ${day.characters.toLocaleString()} characters`}
                  />
                  <span className="text-[8px] text-slate-400">{day.date.slice(8)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card-surface p-5">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Providers
              </h2>
              <ul className="mt-3 space-y-2 text-xs">
                {((overview?.providers ?? []) as Array<{ id: string; label: string; configured: boolean }>).map(
                  (provider) => (
                    <li key={provider.id} className="flex items-center justify-between gap-2">
                      <span className="text-slate-700 dark:text-slate-200">{provider.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          provider.configured
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-slate-200/70 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                        }`}
                      >
                        {provider.configured ? 'key set' : 'no key'}
                      </span>
                    </li>
                  ),
                )}
              </ul>
              <p className="mt-3 border-t border-slate-200/70 pt-3 text-[11px] text-slate-400 dark:border-white/10">
                AI tools: {overview?.ai?.configured ? overview.ai.model : 'not configured'}
              </p>
            </div>

            <div className="card-surface p-5">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Recent failures
              </h2>
              {(overview?.recentFailures ?? []).length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No failed jobs.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {overview.recentFailures.map((failure: any) => (
                    <li key={failure.id} className="rounded-lg bg-rose-500/5 px-2.5 py-2">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">{failure.title}</p>
                      <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{failure.error}</p>
                      <p className="text-[10px] text-slate-400">
                        {failure.providerLabel} · {formatDate(failure.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Publish announcement
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
              <input
                value={announcement.title}
                onChange={(event) => setAnnouncement({ ...announcement, title: event.target.value })}
                placeholder="Title"
                className="field text-sm"
              />
              <input
                value={announcement.body}
                onChange={(event) => setAnnouncement({ ...announcement, body: event.target.value })}
                placeholder="Message shown to users"
                className="field text-sm"
              />
              <button type="button" onClick={() => void postAnnouncement()} className="btn-primary px-4 py-2 text-xs">
                Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-semibold">User</th>
                <th className="py-2 pr-3 font-semibold">Projects</th>
                <th className="py-2 pr-3 font-semibold">Chars used</th>
                <th className="py-2 pr-3 font-semibold">Plan</th>
                <th className="py-2 pr-3 font-semibold">Role</th>
                <th className="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {users.map((user) => (
                <tr key={user.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{user.name}</p>
                    <p className="text-[11px] text-slate-400">{user.email}</p>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">{user.projects}</td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                    {(user.charactersUsed ?? 0).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={user.plan}
                      onChange={(event) => void updateUser(user.id, { plan: event.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] dark:border-white/10 dark:bg-slate-900"
                    >
                      <option value="free">free</option>
                      <option value="premium">premium</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={user.role}
                      onChange={(event) => void updateUser(user.id, { role: event.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] dark:border-white/10 dark:bg-slate-900"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => void removeUser(user.id)}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'jobs' && (
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-semibold">Job</th>
                <th className="py-2 pr-3 font-semibold">User</th>
                <th className="py-2 pr-3 font-semibold">Chars</th>
                <th className="py-2 pr-3 font-semibold">Chunks</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="max-w-[220px] truncate py-2.5 pr-3 text-slate-800 dark:text-slate-100">{job.title}</td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">{job.userEmail}</td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">{job.characters.toLocaleString()}</td>
                  <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                    {job.completedChunks}/{job.totalChunks}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        job.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : job.status === 'failed'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {job.status}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-400">{formatDate(job.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {jobs.length === 0 && <p className="py-4 text-xs text-slate-400">No jobs yet.</p>}
        </div>
      )}

      {tab === 'settings' && settings && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Generation limits
            </h2>
            <div className="mt-3 space-y-2">
              {LIMIT_FIELDS.map((field) => (
                <label key={field.key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">{field.label}</span>
                  <input
                    type="number"
                    min={0}
                    value={settings[field.key] ?? 0}
                    onChange={(event) =>
                      setSettings({ ...settings, [field.key]: Number(event.target.value) })
                    }
                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs dark:border-white/10 dark:bg-slate-900"
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void saveSettings(
                  Object.fromEntries(LIMIT_FIELDS.map((field) => [field.key, Number(settings[field.key])])),
                )
              }
              className="btn-primary mt-4 w-full py-2.5 text-sm"
            >
              Save limits
            </button>
          </div>

          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Access & languages
            </h2>
            <label className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              Guest usage allowed
              <input
                type="checkbox"
                checked={Boolean(settings.guestEnabled)}
                onChange={(event) => void saveSettings({ guestEnabled: event.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-brand-600"
              />
            </label>
            <label className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              Show announcements
              <input
                type="checkbox"
                checked={Boolean(settings.announcementsEnabled)}
                onChange={(event) => void saveSettings({ announcementsEnabled: event.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-brand-600"
              />
            </label>

            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Enabled languages
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['te', 'en', 'hi', 'ta', 'kn', 'ml'].map((code) => {
                const enabled: string[] = settings.enabledLanguages ?? [];
                const on = enabled.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() =>
                      void saveSettings({
                        enabledLanguages: on ? enabled.filter((item) => item !== code) : [...enabled, code],
                      })
                    }
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      on
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              Disabling a language hides it from the studio picker; existing projects keep working.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
