import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

const EditorPage = lazy(() => import('./pages/EditorPage.js'));
const PresentPage = lazy(() => import('./pages/PresentPage.js'));
const JoinPage = lazy(() => import('./pages/JoinPage.js'));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage.js'));

function RouteFallback() {
  return (
    <div className="min-h-dvh bg-[var(--ml-workspace)] flex items-center justify-center text-sm text-[var(--ml-muted)]">
      กำลังโหลด…
    </div>
  );
}

export function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<EditorPage />} />
        <Route path="/edit/:deckId" element={<EditorPage />} />
        <Route path="/present/:code" element={<PresentPage />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/join/:code" element={<JoinPage />} />
        <Route path="/admin-login" element={<AdminLoginPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
