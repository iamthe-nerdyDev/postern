import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useMediaQuery } from "./lib/useMediaQuery";
import { LoginPage } from "./pages/LoginPage";
import { MailPage } from "./pages/MailPage";
import { ThreadPage } from "./pages/ThreadPage";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { ContactsPage } from "./pages/ContactsPage";
import { ScheduledPage } from "./pages/ScheduledPage";
import { DraftsPage } from "./pages/DraftsPage";
import { Spinner } from "./components/Spinner";
import { UnreadSync } from "./components/UnreadSync";

function FullScreenLoader() {
  return (
    <div className="flex h-full items-center justify-center bg-background-full">
      <Spinner />
    </div>
  );
}

function MailRoute() {
  const { threadId } = useParams<{ threadId?: string }>();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  if (threadId && !isDesktop) return <ThreadPage />;
  return <MailPage />;
}

export function App() {
  const { user, loading } = useAuth();

  if (loading) return <FullScreenLoader />;

  return (
    <>
      <UnreadSync />
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route path="/change-password" element={user ? <ChangePasswordPage /> : <Navigate to="/login" replace />} />

        <Route path="/" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/trash" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/archived" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/starred" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/sent" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/settings" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/t/:threadId" element={user ? <MailRoute /> : <Navigate to="/login" replace />} />
        <Route path="/drafts" element={user ? <DraftsPage /> : <Navigate to="/login" replace />} />
        <Route path="/contacts" element={user ? <ContactsPage /> : <Navigate to="/login" replace />} />
        <Route path="/scheduled" element={user ? <ScheduledPage /> : <Navigate to="/login" replace />} />

        <Route
          path="/admin"
          element={user?.role === "owner" ? <MailRoute /> : <Navigate to="/" replace />}
        />
        <Route
          path="/admin/:section"
          element={user?.role === "owner" ? <MailRoute /> : <Navigate to="/" replace />}
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
