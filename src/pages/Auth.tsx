import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../App';
import Logo from '../components/Logo';
import { api } from '../lib/api';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

const COPY: Record<Mode, { title: string; subtitle: string; action: string }> = {
  login: { title: 'Welcome back', subtitle: 'Sign in to your VOICE MASTER AI studio.', action: 'Sign in' },
  register: { title: 'Create your account', subtitle: 'Start converting Telugu and English text into natural speech.', action: 'Create account' },
  forgot: { title: 'Reset your password', subtitle: 'Enter your email and we will issue a reset link.', action: 'Send reset link' },
  reset: { title: 'Choose a new password', subtitle: 'Paste the reset token and set a new password.', action: 'Update password' },
};

export default function AuthPage({ mode }: { mode: Mode }) {
  const { refresh, guestEnabled, googleEnabled, user } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/studio';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(params.get('token') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user && (mode === 'login' || mode === 'register')) navigate(next, { replace: true });
  }, [user, mode, navigate, next]);

  useEffect(() => {
    const oauthError = params.get('error');
    if (oauthError) setError(oauthError);
  }, [params]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await api.login(email.trim(), password);
        await refresh();
        navigate(next, { replace: true });
      } else if (mode === 'register') {
        await api.register(name.trim() || email.split('@')[0], email.trim(), password);
        await refresh();
        navigate(next, { replace: true });
      } else if (mode === 'forgot') {
        const data = await api.forgot(email.trim());
        setInfo(
          data.resetToken
            ? `Reset token: ${data.resetToken} — open /reset?token=${data.resetToken} to set a new password.`
            : data.message,
        );
      } else {
        await api.reset(token.trim(), password);
        setInfo('Password updated. You can sign in now.');
        setTimeout(() => navigate('/login', { replace: true }), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function continueAsGuest() {
    setBusy(true);
    setError(null);
    try {
      await api.guest();
      await refresh();
      navigate('/studio', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Guest access is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  const copy = COPY[mode];

  return (
    <div className="mx-auto flex min-h-[78vh] max-w-5xl items-center justify-center py-8">
      <div className="grid w-full gap-8 lg:grid-cols-[1.05fr_1fr] lg:items-center">
        <div className="hidden lg:block">
          <Logo size={48} withWordmark />
          <h1 className="mt-8 font-display text-4xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white">
            Telugu + English,
            <span className="gradient-text"> one natural voice track</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Mixed-language detection, sentence-aware chunking, loudness-normalised 48 kHz output
            and downloads in MP3, WAV or M4A.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {['Automatic script detection per word', 'Retry only the chunks that failed', 'Pronunciation dictionary for names'].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">✓</span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="card-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">{copy.title}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>

          <form onSubmit={submit} className="mt-6 space-y-3">
            {mode === 'register' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  className="field field-dark"
                />
              </label>
            )}

            {mode !== 'reset' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {mode === 'login' ? 'Email or username' : 'Email'}
                </span>
                <input
                  type={mode === 'login' ? 'text' : 'email'}
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={mode === 'login' ? 'you@example.com or your username' : 'you@example.com'}
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  className="field field-dark"
                />
              </label>
            )}

            {mode === 'reset' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Reset token</span>
                <input
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="Paste the token from the reset link"
                  className="field field-dark font-mono text-xs"
                />
              </label>
            )}

            {mode !== 'forgot' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {mode === 'reset' ? 'New password' : 'Password'}
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="field field-dark"
                />
              </label>
            )}

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>
            )}
            {info && (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs break-words text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{info}</p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-3">
              {busy ? 'Please wait…' : copy.action}
            </button>
          </form>

          {(mode === 'login' || mode === 'register') && (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-widest text-slate-400">
                <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
                or
                <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              </div>

              <div className="space-y-2">
                {googleEnabled ? (
                  <a href="/api/auth/google" className="btn-ghost w-full py-2.5 text-sm">
                    <svg viewBox="0 0 24 24" className="h-4 w-4">
                      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.7 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c5.7 0 9.4-4 9.4-9.6 0-.7-.1-1.2-.2-1.8H12Z" />
                    </svg>
                    Continue with Google
                  </a>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 px-3 py-2 text-center text-[11px] text-slate-400 dark:border-white/10">
                    Google sign-in is not configured on this deployment.
                  </p>
                )}

                {guestEnabled && (
                  <button type="button" onClick={continueAsGuest} disabled={busy} className="btn-ghost w-full py-2.5 text-sm">
                    Continue as guest
                  </button>
                )}
              </div>
            </>
          )}

          <div className="mt-5 space-y-1 text-center text-xs text-slate-500 dark:text-slate-400">
            {mode === 'login' && (
              <>
                <p>
                  New here?{' '}
                  <Link to="/register" className="font-semibold text-brand-600 hover:underline dark:text-cyan-300">Create an account</Link>
                </p>
                <p>
                  <Link to="/forgot" className="hover:underline">Forgot your password?</Link>
                </p>
              </>
            )}
            {mode === 'register' && (
              <p>
                Already registered?{' '}
                <Link to="/login" className="font-semibold text-brand-600 hover:underline dark:text-cyan-300">Sign in</Link>
              </p>
            )}
            {(mode === 'forgot' || mode === 'reset') && (
              <p>
                <Link to="/login" className="hover:underline">Back to sign in</Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
