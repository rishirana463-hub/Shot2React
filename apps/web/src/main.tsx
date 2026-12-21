import React from "react";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppProvider, useApp } from "./context";
import { Loading, Shell, ErrorMessage, Empty } from "./components";
import { Home } from "./Home";
import { showcaseOnly } from "./showcase";
import "./styles.css";
import "./studio.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./press.css";
import "./project-intake.css";
try {
  document.documentElement.dataset.theme =
    localStorage.getItem("s2r-theme") === "dark" ? "dark" : "light";
} catch {
  /* Storage is optional. */
}
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/500-italic.css";

function loadPage<Page extends keyof typeof import("./pages")>(name: Page) {
  return React.lazy(async () => ({ default: (await import("./pages"))[name] }));
}
const Auth = loadPage("Auth");
const Library = loadPage("Library");
const NewProject = loadPage("NewProject");
const SettingsPage = loadPage("SettingsPage");
const SharedPage = loadPage("SharedPage");
const Workspace = React.lazy(async () => ({
  default: (await import("./workspace")).Workspace,
}));

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20000, refetchOnWindowFocus: false, retry: 1 },
  },
});
function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading, error } = useApp();
  const location = useLocation();
  if (loading) return <Loading />;
  if (error)
    return (
      <Shell>
        <ErrorMessage error="We couldn’t connect to the server. Please reload and try again." />
      </Shell>
    );
  return user ? (
    <>{children}</>
  ) : (
    <Navigate to="/login" state={{ from: location.pathname }} replace />
  );
}
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <Empty
        title="Something interrupted your workspace"
        description="Your saved projects are safe. Reload to continue."
      >
        <button className="button primary" onClick={() => location.reload()}>
          Reload workspace
        </button>
      </Empty>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const { pathname } = useLocation();
  if (showcaseOnly && pathname !== "/" && pathname !== "/terms")
    return <Navigate to="/" replace />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Auth />} />
      <Route path="/register" element={<Auth register />} />
      <Route
        path="/app"
        element={
          <Protected>
            <Library />
          </Protected>
        }
      />
      <Route
        path="/app/new"
        element={
          <Protected>
            <NewProject />
          </Protected>
        }
      />
      <Route
        path="/app/p/:projectId"
        element={
          <Protected>
            <Workspace />
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <SettingsPage />
          </Protected>
        }
      />
      <Route path="/s/:token" element={<SharedPage />} />
      <Route
        path="/terms"
        element={
          <Shell title="Terms of use">
            <h1>Build responsibly.</h1>
            <p>
              Upload only screenshots you have permission to use. Do not use
              Shot2React or shared previews for impersonation, phishing,
              credential collection, or unlawful content.
            </p>
            <p>
              Generated code is a starting point. Review it before publishing.
              Shared previews are AI-generated and do not represent the original
              brand or website. Use Report on a shared page to flag abuse.
            </p>
            <p>
              Screenshots are sent to the configured AI provider when
              generating. They remain private in Shot2React. Deleting your
              account removes your records and queues any temporarily
              unavailable storage objects for deletion.
            </p>
          </Shell>
        }
      />
      <Route
        path="*"
        element={
          <Shell>
            <Empty
              title="This page wandered off"
              description="Head back to your workspace to keep creating."
            >
              <a href="/" className="button primary">
                Back to overview
              </a>
            </Empty>
          </Shell>
        }
      />
    </Routes>
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <AppProvider>
            <React.Suspense fallback={<Loading />}>
              <App />
            </React.Suspense>
          </AppProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
