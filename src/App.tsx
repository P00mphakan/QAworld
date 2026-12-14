import { Suspense, lazy, useEffect, useRef, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './lib/api.js';
import { AuthProvider, useAuth } from './lib/auth.js';

const AuthPage = lazy(() => import('./pages/AuthPage.js'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.js'));
const AccountSettingsPage = lazy(() => import('./pages/AccountSettingsPage.js'));
const OwnerAdminPage = lazy(() => import('./pages/OwnerAdminPage.js'));
const EditorPage = lazy(() => import('./pages/EditorPage.js'));
const PresentPage = lazy(() => import('./pages/PresentPage.js'));
const JoinPage = lazy(() => import('./pages/JoinPage.js'));

function RouteBeacon() {
  const location = useLocation();
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    const path = location.pathname;
    if (path.startsWith('/owner-admin')) return;
    if (lastPathRef.current === path) return;
    lastPathRef.current = path;
    api.sendVisitBeacon(path);
  }, [location.pathname]);

  return null;
}

function RouteFallback() {
  return (
    <div className="min-h-dvh bg-[var(--ml-workspace)] flex items-center justify-center text-sm text-[var(--ml-muted)]">
      กำลังโหลด…
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <RouteFallback />;
  }
  if (!user) {
    return <AuthPage />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <RouteBeacon />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route
            path="/"
            element={
              <RequireAuth>
                <ProjectsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/account"
            element={
              <RequireAuth>
                <AccountSettingsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/owner-admin"
            element={
              <RequireAuth>
                <OwnerAdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/edit/:deckId"
            element={
              <RequireAuth>
                <EditorPage />
              </RequireAuth>
            }
          />
          <Route
            path="/present/:code"
            element={
              <RequireAuth>
                <PresentPage />
              </RequireAuth>
            }
          />
          {/* Public participant routes — no login required */}
          <Route path="/join" element={<JoinPage />} />
          <Route path="/join/:code" element={<JoinPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  );
}

export default App;
