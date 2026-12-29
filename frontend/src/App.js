import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { useAuth } from "./hooks/useAuth";
import LandingPage from "./pages/LandingPage";

// Visitors who only read the front page don't download the app.
const AuthPage = lazy(() => import("./pages/AuthPage"));
const ChatPage = lazy(() => import("./pages/ChatPage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const InvestigationsPage = lazy(() => import("./pages/InvestigationsPage"));

const Loading = () => (
  <div role="status" aria-label="Loading" className="flex min-h-[100dvh] items-center justify-center">
    <Loader2 className="h-6 w-6 animate-spin text-tertiary" />
  </div>
);

function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const from = useLocation();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to="/login" state={{ from }} replace />;
  return children;
}

const secure = (page) => <RequireAuth>{page}</RequireAuth>;

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/chat/:conversationId?" element={secure(<ChatPage />)} />
        <Route path="/library" element={secure(<LibraryPage />)} />
        <Route path="/upload" element={<Navigate to="/library?add=1" replace />} />
        <Route path="/investigations/:investigationId?" element={secure(<InvestigationsPage />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
