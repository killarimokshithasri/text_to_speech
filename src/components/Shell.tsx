import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../App';
import Logo from './Logo';

const PUBLIC_ROUTES = ['/', '/login', '/register', '/forgot', '/reset', '/setup'];

const NAV = [
  { to: '/studio', label: 'Studio', icon: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm7-3a7 7 0 0 1-14 0M12 19v3' },
  { to: '/projects', label: 'Projects', icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z' },
  { to: '/voices', label: 'Voices', icon: 'M4 12h2m2-5v10m4-14v18m4-13v8m4-5v2' },
  { to: '/tools', label: 'AI Tools', icon: 'M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1' },
  { to: '/pronunciation', label: 'Pronunciation', icon: 'M4 6h16M4 12h10M4 18h7' },
];

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
      <path d={path} />
    </svg>
  );
}

export default function Shell({
  children,
  theme,
  onToggleTheme,
}: {
  children: ReactNode;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}) {
  const { user, quota, signOut } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const minimal = PUBLIC_ROUTES.includes(location.pathname);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const initials = (user?.name || user?.email || 'V').trim().slice(0, 2).toUpperCase();

  const themeButton = (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200/70 bg-white/70 text-slate-600 transition hover:text-brand-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-cyan-300"
    >
      {theme === 'dark' ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-5 w-5">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-5 w-5">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-brand-500/20 blur-[130px] dark:bg-brand-600/25" />
        <div className="absolute top-1/3 -right-32 h-[420px] w-[420px] rounded-full bg-cyan-400/15 blur-[120px]" />
        <div className="absolute -bottom-40 -left-24 h-[420px] w-[420px] rounded-full bg-blue-500/15 blur-[120px]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0620]/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to={user ? '/studio' : '/'} className="shrink-0">
            <Logo size={36} />
          </Link>

          {!minimal && user && (
            <nav className="ml-4 hidden items-center gap-1 lg:flex">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-brand-500/10 text-brand-700 dark:bg-white/10 dark:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                    }`
                  }
                >
                  <Icon path={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              {user.role === 'admin' && (
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                    }`
                  }
                >
                  <Icon path="M12 3 4 6v6c0 4.4 3.4 8.3 8 9 4.6-.7 8-4.6 8-9V6l-8-3Z" />
                  <span>Admin</span>
                </NavLink>
              )}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {!minimal && quota && (
              <div className="hidden items-center gap-2 rounded-xl border border-slate-200/70 bg-white/60 px-3 py-1.5 text-xs font-medium text-slate-600 sm:flex dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {quota.remainingCharsToday.toLocaleString()} chars left today
              </div>
            )}
            {!user && (
              <>
                <Link to="/pricing" className="hidden text-sm font-medium text-slate-600 hover:text-brand-600 sm:block dark:text-slate-300 dark:hover:text-cyan-300">
                  Pricing
                </Link>
                <Link
                  to="/login"
                  className="rounded-xl bg-gradient-to-r from-brand-500 via-blue-500 to-cyan-400 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-brand-500/25 transition hover:brightness-110"
                >
                  Sign in
                </Link>
              </>
            )}
            {themeButton}
            {user && (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-xl border border-slate-200/70 bg-white/70 p-1 pr-2 transition hover:border-brand-300 dark:border-white/10 dark:bg-white/5"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                >
                  <span
                    className="grid h-8 w-8 place-items-center rounded-lg text-xs font-bold text-white"
                    style={{ backgroundColor: user.avatarColor }}
                  >
                    {initials}
                  </span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 text-slate-400">
                    <path d="m6 9 6 6 6-6" strokeLinecap="round" />
                  </svg>
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#130b2e]">
                    <div className="border-b border-slate-100 px-4 py-3 dark:border-white/10">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user.name}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                      <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-brand-500/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-600 dark:text-cyan-300">
                        {user.plan} plan{user.role === 'admin' ? ' · admin' : ''}
                      </span>
                    </div>
                    <div className="p-1.5 text-sm">
                      <Link to="/account" className="block rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        Account & usage
                      </Link>
                      <Link to="/pricing" className="block rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        Plans
                      </Link>
                      <Link to="/setup" className="block rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        Setup & API keys
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          await signOut();
                          navigate('/');
                        }}
                        className="mt-1 block w-full rounded-lg px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {!minimal && user && (
          <nav className="flex gap-1 overflow-x-auto border-t border-slate-200/70 px-3 py-2 lg:hidden dark:border-white/10">
            {NAV.concat(user.role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: 'M12 3 4 6v6c0 4.4 3.4 8.3 8 9 4.6-.7 8-4.6 8-9V6l-8-3Z' }] : []).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-brand-500/15 text-brand-700 dark:bg-white/10 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`
                }
              >
                <Icon path={item.icon} />
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6">{children}</main>

      <footer className="border-t border-slate-200/70 py-8 dark:border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 dark:text-slate-400">
          <p>© {new Date().getFullYear()} VOICE MASTER AI — Turn Your Words Into Natural Human Speech.</p>
          <div className="flex items-center gap-4">
            <Link to="/pricing" className="hover:text-brand-600 dark:hover:text-cyan-300">Plans</Link>
            <Link to="/setup" className="hover:text-brand-600 dark:hover:text-cyan-300">Setup</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
