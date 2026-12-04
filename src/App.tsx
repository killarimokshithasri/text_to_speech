import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api, type Quota, type SessionUser } from './lib/api';
import Shell from './components/Shell';
import Landing from './pages/Landing';
import Studio from './pages/Studio';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import VoicesPage from './pages/Voices';
import ToolsPage from './pages/Tools';
import PronunciationPage from './pages/Pronunciation';
import Account from './pages/Account';
import Pricing from './pages/Pricing';
import Admin from './pages/Admin';
import Setup from './pages/Setup';
import AuthPage from './pages/Auth';

interface SessionValue {
  user: SessionUser | null;
  quota: Quota | null;
  loading: boolean;
  guestEnabled: boolean;
  googleEnabled: boolean;
  refresh: () => Promise<void>;
  refreshQuota: () => Promise<void>;
  setQuota: (quota: Quota) => void;
  setUser: (user: SessionUser | null) => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({
  user: null,
  quota: null,
  loading: true,
  guestEnabled: true,
  googleEnabled: false,
  refresh: async () => {},
  refreshQuota: async () => {},
  setQuota: () => {},
  setUser: () => {},
  signOut: async () => {},
});

export function useSession() {
  return useContext(SessionContext);
}

function Loading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="h-11 w-11 animate-spin rounded-full border-2 border-brand-500/30 border-t-brand-500" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading VOICE MASTER AI…</p>
      </div>
    </div>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return <>{children}</>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login?next=%2Fadmin" replace />;
  if (user.role !== 'admin') {
    return (
      <div className="card-surface mx-auto mt-10 max-w-lg p-8 text-center">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">Administrator only</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          This area is restricted to accounts with the administrator role.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [quota, setQuotaState] = useState<Quota | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestEnabled, setGuestEnabled] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (localStorage.getItem('vm-theme') as 'dark' | 'light') || 'dark',
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('vm-theme', theme);
  }, [theme]);

  const refresh = useCallback(async () => {
    try {
      const data = await api.session();
      setUser(data.user);
      setQuotaState(data.quota ?? null);
      setGuestEnabled(data.guestEnabled);
      setGoogleEnabled(data.googleEnabled);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setQuotaState(null);
    }
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      quota,
      loading,
      guestEnabled,
      googleEnabled,
      refresh,
      refreshQuota: refresh,
      setQuota: setQuotaState,
      setUser,
      signOut,
    }),
    [user, quota, loading, guestEnabled, googleEnabled, refresh, signOut],
  );

  return (
    <SessionContext.Provider value={value}>
      <Shell theme={theme} onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/forgot" element={<AuthPage mode="forgot" />} />
          <Route path="/reset" element={<AuthPage mode="reset" />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/setup" element={<Setup />} />
          <Route
            path="/studio"
            element={
              <Protected>
                <Studio />
              </Protected>
            }
          />
          <Route
            path="/projects"
            element={
              <Protected>
                <Projects />
              </Protected>
            }
          />
          <Route
            path="/projects/:id"
            element={
              <Protected>
                <ProjectDetail />
              </Protected>
            }
          />
          <Route
            path="/voices"
            element={
              <Protected>
                <VoicesPage />
              </Protected>
            }
          />
          <Route
            path="/tools"
            element={
              <Protected>
                <ToolsPage />
              </Protected>
            }
          />
          <Route
            path="/pronunciation"
            element={
              <Protected>
                <PronunciationPage />
              </Protected>
            }
          />
          <Route
            path="/account"
            element={
              <Protected>
                <Account />
              </Protected>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminOnly>
                <Admin />
              </AdminOnly>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </SessionContext.Provider>
  );
}
