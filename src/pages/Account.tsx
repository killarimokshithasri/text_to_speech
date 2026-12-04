import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../App';
import { api, formatDate, type Quota } from '../lib/api';

export default function Account() {
  const { user, quota, setUser, refreshQuota } = useSession();
  const [name, setName] = useState(user?.name ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<{
    quota: Quota;
    totals: { characters: number; generations: number; audioMinutes: number };
    records: Array<{ id: string; characters: number; createdAt: string; providerLabel: string; title: string }>;
  } | null>(null);

  useEffect(() => {
    api
      .usage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const data = await api.updateProfile({ name: name.trim() });
      setUser(data.user);
      setMessage('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your profile.');
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password changed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;
  const live = quota;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Account
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {user.email} · {user.authProvider === 'google' ? 'Google sign-in' : user.authProvider === 'guest' ? 'Guest session' : 'Email & password'}
        </p>
      </div>

      {(message || error) && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm ${
            error
              ? 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
          }`}
        >
          {error ?? message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={saveProfile} className="card-surface p-5">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Profile</h2>
          <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Display name
            <input value={name} onChange={(event) => setName(event.target.value)} className="field mt-1 text-sm" />
          </label>
          <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Email
            <input value={user.email} readOnly className="field mt-1 text-sm opacity-60" />
          </label>
          <button type="submit" disabled={busy || name.trim() === user.name} className="btn-primary mt-4 py-2.5 text-sm">
            Save profile
          </button>
          <p className="mt-3 text-[11px] text-slate-400">Member since {formatDate(user.createdAt)}</p>
        </form>

        {user.authProvider === 'password' ? (
          <form onSubmit={savePassword} className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Password
            </h2>
            <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Current password
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className="field mt-1 text-sm"
                autoComplete="current-password"
              />
            </label>
            <label className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              New password
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="field mt-1 text-sm"
                autoComplete="new-password"
              />
            </label>
            <button type="submit" disabled={busy || !currentPassword || newPassword.length < 8} className="btn-primary mt-4 py-2.5 text-sm">
              Change password
            </button>
            <p className="mt-3 text-[11px] text-slate-400">Minimum 8 characters.</p>
          </form>
        ) : (
          <div className="card-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              Password
            </h2>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              This account signs in with {user.authProvider === 'google' ? 'Google' : 'a guest session'}, so there is
              no password to manage here.
            </p>
          </div>
        )}
      </div>

      <div className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Usage
          </h2>
          <Link to="/pricing" className="text-[11px] font-semibold text-brand-600 dark:text-cyan-300">
            Compare plans →
          </Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            ['Characters used today', `${(live?.usedCharsToday ?? 0).toLocaleString()} / ${(live?.dailyChars ?? 0).toLocaleString()}`],
            ['Generations today', `${live?.usedGenerationsToday ?? 0} / ${live?.dailyGenerations ?? 0}`],
            ['Audio created', `${usage?.totals.audioMinutes ?? 0} min`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/5">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
              <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">{value}</p>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => void refreshQuota()} className="btn-ghost mt-3 py-1.5 text-[11px]">
          Refresh usage
        </button>

        {usage && usage.records.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Project</th>
                  <th className="py-2 pr-3 font-semibold">Characters</th>
                  <th className="py-2 pr-3 font-semibold">Engine</th>
                  <th className="py-2 font-semibold">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                {usage.records.slice(0, 10).map((record) => (
                  <tr key={record.id}>
                    <td className="max-w-[220px] truncate py-2 pr-3 text-slate-700 dark:text-slate-200">{record.title}</td>
                    <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{record.characters.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{record.providerLabel}</td>
                    <td className="py-2 text-slate-400">{formatDate(record.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
