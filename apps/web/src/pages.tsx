import {
  useState,
  useEffect,
  lazy,
  Suspense,
  useRef,
  useCallback,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  useQuery,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Upload,
  ImagePlus,
  Code2,
  Sparkles,
  Check,
  Plus,
  Search,
  MoreHorizontal,
  Trash2,
  Pencil,
  Layers,
  ShieldCheck,
  Monitor,
  MousePointer2,
  Command,
  Copy,
  Flag,
  Leaf,
  X,
  Download,
} from "lucide-react";
import type { Project, Version } from "@shot2react/shared";
import { validateImage, registration, credentials } from "@shot2react/shared";
import {
  Shell,
  StudioSample,
  PageHeading,
  Modal,
  Empty,
  ErrorMessage,
  Loading,
  Mark,
} from "./components";
import { useApp } from "./context";
import { api, json, date, sampleImage, copy } from "./lib";
const Preview = lazy(() => import("./preview"));
export function Home() {
  const { user } = useApp();
  return (
    <Shell>
      <section className="home-heading">
        <div>
          <div className="eyebrow">
            <span className="green-dot" /> A SMALL TOOL FOR BIG IDEAS
          </div>
          <h1>
            From pixels to <em>possibilities.</em>
          </h1>
          <p>
            Turn any screenshot into beautiful React code.
            <br className="mobile-break" /> Make it yours, one idea at a time.
          </p>
        </div>
        <Link to="/app/new" className="button primary">
          <Plus size={17} /> Create a project <ArrowUpRight size={16} />
        </Link>
      </section>
      <section className="showcase">
        <div className="showcase-top">
          <span>
            <span className="green-dot" /> YOUR NEXT BUILD STARTS WITH A
            SCREENSHOT
          </span>
          <span>
            Image in. Component out. <Sparkles size={14} />
          </span>
        </div>
        <div className="transformation">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="shot-card"
          >
            <div className="window-bar">
              <span className="traffic">
                <i />
                <i />
                <i />
              </span>
              <span>your-inspiration.png</span>
              <span className="window-tag">PNG</span>
            </div>
            <StudioSample />
            <div className="image-caption">
              <span>
                <ImagePlus size={13} /> A little inspiration
              </span>
              <span>1100 × 800</span>
            </div>
          </motion.div>
          <div className="transform-arrow">
            <Sparkles size={23} />
            <ArrowRight size={21} />
          </div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15 }}
            className="result-card"
          >
            <div className="window-bar">
              <span className="result-tab">
                <Code2 size={14} /> App.jsx
              </span>
              <span className="ready-badge">
                <span className="green-dot" /> Ready to make yours
              </span>
            </div>
            <div className="demo-code">
              <div>
                <i>1</i>
                <span className="syntax-purple">import</span> {"{"} Leaf {"}"}{" "}
                <span className="syntax-purple">from</span>{" "}
                <span className="syntax-green">'lucide-react'</span>;
              </div>
              <div>
                <i>2</i>
              </div>
              <div>
                <i>3</i>
                <span className="syntax-purple">
                  export default function
                </span>{" "}
                <span className="syntax-blue">App</span>() {"{"}
              </div>
              <div>
                <i>4</i>　<span className="syntax-purple">return</span> (
              </div>
              <div>
                <i>5</i>　　&lt;<span className="syntax-red">main</span>{" "}
                <span className="syntax-blue">className</span>=
                <span className="syntax-green">"bg-[#f4f3eb]"</span>&gt;
              </div>
              <div>
                <i>6</i>　　　&lt;<span className="syntax-red">nav</span>{" "}
                <span className="syntax-blue">className</span>=
                <span className="syntax-green">"flex items-center"</span>&gt;
              </div>
              <div>
                <i>7</i>　　　　&lt;<span className="syntax-red">Leaf</span>{" "}
                /&gt; form & field
              </div>
              <div>
                <i>8</i>　　　&lt;/<span className="syntax-red">nav</span>&gt;
              </div>
              <div>
                <i>9</i>　　　&lt;<span className="syntax-red">h1</span>{" "}
                <span className="syntax-blue">className</span>=
                <span className="syntax-green">"text-7xl font-serif"</span>&gt;
              </div>
              <div>
                <i>10</i>　　　　Good things grow from great design.
              </div>
              <div>
                <i>11</i>　　　&lt;/<span className="syntax-red">h1</span>&gt;
              </div>
              <div>
                <i>12</i>　　&lt;/<span className="syntax-red">main</span>&gt;
              </div>
              <div>
                <i>13</i>　);
              </div>
              <div>
                <i>14</i>
                {"}"}
              </div>
            </div>
            <div className="code-caption">
              <span>
                <span className="react-symbol">⚛</span> React <b>+</b>{" "}
                <span className="tailwind-symbol">≈</span> Tailwind CSS
              </span>
              <span>
                <Check size={13} /> Editable. Exportable. Yours.
              </span>
            </div>
          </motion.div>
          <div className="floating-label">
            <MousePointer2 size={13} fill="currentColor" /> Your next great idea
          </div>
        </div>
        <div className="showcase-bottom">
          <div className="tiny-stack">
            <span>
              <ImagePlus size={16} />
            </span>
            <span>
              <Code2 size={16} />
            </span>
            <span>
              <Check size={16} />
            </span>
          </div>
          <p>
            Less rebuilding. <strong>More creating.</strong>
          </p>
          <Link to="/app/new">
            Try it for yourself <ArrowRight size={15} />
          </Link>
        </div>
      </section>
      <div className="benefits">
        <span>
          <Code2 /> Clean React + Tailwind
        </span>
        <span>
          <Monitor /> Live, interactive preview
        </span>
        <span>
          <Layers /> Every version, saved
        </span>
        <span>
          <ShieldCheck /> Your screenshots stay private
        </span>
      </div>
      <section id="how-it-works" className="how-section">
        <div className="section-heading">
          <div>
            <h2>A head start for your next idea.</h2>
            <p>
              Learners can explore how a design becomes React. Freelancers can
              turn approved mockups into a first draft. Product teams can test
              an idea before investing in a full build.
            </p>
          </div>
        </div>
        <div className="section-heading">
          <h2>A screenshot. A spark. A starting point.</h2>
          <span>THREE STEPS TO SOMETHING GOOD</span>
        </div>
        <div className="steps">
          <article>
            <span className="step-icon">
              <Upload size={21} />
            </span>
            <span className="step-number">01</span>
            <h3>Drop your inspiration</h3>
            <p>
              A screenshot, a mockup, that UI you love.
              <br />
              Upload it or paste it right in.
            </p>
          </article>
          <article>
            <span className="step-icon">
              <Sparkles size={21} />
            </span>
            <span className="step-number">02</span>
            <h3>Watch it come to life</h3>
            <p>
              Get a React component and a live preview.
              <br />
              Thoughtful code, ready to build on.
            </p>
          </article>
          <article>
            <span className="step-icon">
              <MousePointer2 size={21} />
            </span>
            <span className="step-number">03</span>
            <h3>Make it your own</h3>
            <p>
              Ask for a change. Explore a new direction.
              <br />
              Then share it or take the code with you.
            </p>
          </article>
        </div>
      </section>
      <footer className="page-footer">
        <span>
          Made for the joy of building. <Link to="/terms">Terms of use</Link>
        </span>
        <span>
          A little screenshot goes a long way. <Leaf size={13} />
        </span>
      </footer>
    </Shell>
  );
}
export function Auth({ register = false }: { register?: boolean }) {
  const { config, refresh } = useApp();
  const nav = useNavigate(),
    location = useLocation();
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setError("");
  }, [register]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = (register ? registration : credentials).safeParse({
      name,
      email,
      password,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      await api(
        "/auth/" + (register ? "register" : "login"),
        json(parsed.data),
      );
      await refresh();
      nav((location.state as any)?.from || "/app");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell title={register ? "Create account" : "Welcome back"}>
      <div className="auth-layout">
        <div className="auth-intro">
          <span className="eyebrow">YOUR IDEAS HAVE A HOME HERE</span>
          <h1>
            Good things start
            <br />
            with a <em>little spark.</em>
          </h1>
          <p>
            Build something you’ve been imagining.
            <br />
            We’ll help with the first few thousand pixels.
          </p>
          <div className="auth-sample">
            <StudioSample compact />
          </div>
        </div>
        <div className="auth-card">
          <Mark />
          <h2>{register ? "Create your workspace" : "Welcome back."}</h2>
          <p>
            {register
              ? "A fresh canvas for your next great idea."
              : "Your next idea is right where you left it."}
          </p>
          {config?.googleEnabled && (
            <>
              <a className="button google-button" href="/api/auth/google">
                <b>G</b> Continue with Google
              </a>
              <div className="or-divider">or use your email</div>
            </>
          )}
          <ErrorMessage
            error={
              error ||
              (location.search.includes("error=")
                ? "Google sign-in could not complete. If you already have an email account, sign in with your password."
                : "")
            }
          />
          <form onSubmit={submit}>
            {register && (
              <label>
                Your name
                <input
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Morgan"
                  required
                  maxLength={80}
                />
              </label>
            )}
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  register ? "At least 10 characters" : "Your password"
                }
                minLength={10}
                maxLength={128}
                required
              />
            </label>
            <button className="button primary full" disabled={busy}>
              {busy
                ? "Opening your workspace…"
                : register
                  ? "Create account"
                  : "Sign in"}
              <ArrowRight size={16} />
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Already have an account?" : "New around here?"}{" "}
            <Link to={register ? "/login" : "/register"} state={location.state}>
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
          <div className="auth-foot">
            <ShieldCheck size={14} /> Private by default. Yours to create.
          </div>
        </div>
      </div>
    </Shell>
  );
}
export function Library() {
  const { notify } = useApp();
  const client = useQueryClient();
  const [search, setSearch] = useState(""),
    [dialog, setDialog] = useState<{
      project: Project;
      action: "rename" | "delete";
    } | null>(null),
    [title, setTitle] = useState(""),
    [busy, setBusy] = useState(false);
  type ProjectPage = { projects: Project[]; nextCursor: string | null };
  const query = useInfiniteQuery<
    ProjectPage,
    Error,
    InfiniteData<ProjectPage>,
    [string, string],
    string | null
  >({
    queryKey: ["projects", search],
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
    queryFn: ({ pageParam }) =>
      api<{ projects: Project[]; nextCursor: string | null }>(
        "/projects?q=" +
          encodeURIComponent(search) +
          (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : ""),
      ),
  });
  const projects = Array.from(
    new Map(
      (query.data?.pages.flatMap((page) => page.projects) || []).map((p) => [
        p.id,
        p,
      ]),
    ).values(),
  );
  async function mutate() {
    if (!dialog) return;
    setBusy(true);
    try {
      await api(
        "/projects/" + dialog.project.id,
        dialog.action === "delete"
          ? json({}, "DELETE")
          : json({ title }, "PATCH"),
      );
      setDialog(null);
      await client.invalidateQueries({ queryKey: ["projects"] });
      notify(
        dialog.action === "delete" ? "Project deleted." : "Project renamed.",
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell title="My library">
      <PageHeading
        eyebrow="YOUR IDEAS, ALL TOGETHER"
        title="The things you’re making."
        description="Every screenshot, every iteration. A little collection of possibility."
        action={
          <Link className="button primary" to="/app/new">
            <Plus size={16} /> New project
          </Link>
        }
      />
      <div className="library-toolbar">
        <div className="tab-label">
          <Layers size={16} /> All projects{" "}
          <span>
            {projects.length}
            {query.hasNextPage ? "+" : ""}
          </span>
        </div>
        <label className="search-box">
          <Search size={16} />
          <input
            aria-label="Search projects"
            placeholder="Find a project…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
          />
          <kbd>⌕</kbd>
        </label>
      </div>
      {query.isLoading ? (
        <div className="project-grid project-loading" role="status">
          <span className="sr-only">Loading projects…</span>
          <div />
          <div />
          <div />
        </div>
      ) : query.error ? (
        <>
          <ErrorMessage error={query.error.message} />
          <button
            className="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? "Retrying…" : "Try again"}
          </button>
        </>
      ) : !projects.length ? (
        <div className="library-empty">
          <Empty
            icon={<Layers size={27} />}
            title={
              search ? "No projects found" : "Make room for your next idea."
            }
            description={
              search
                ? "Try another name or create something new."
                : "Drop screenshots anywhere or try the sample in a new project. Choose Generate in the workspace, then describe a change or export your code."
            }
          >
            {search ? (
              <button className="button" onClick={() => setSearch("")}>
                Clear search
              </button>
            ) : (
              <Link className="button primary" to="/app/new">
                <Plus size={16} /> Create your first project
              </Link>
            )}
          </Empty>
          <div className="empty-studio">
            <StudioSample compact />
            <span>A little inspiration to get you started ↗</span>
          </div>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((p) => (
            <article key={p.id} className="project-card">
              <Link to={"/app/p/" + p.id} className="project-image">
                <img
                  src={p.imageUrls?.[0] ?? "/api/projects/" + p.id + "/image"}
                  alt={p.title + " screenshot"}
                  loading="lazy"
                />
                <span className="project-open">
                  Open workspace <ArrowUpRight size={15} />
                </span>
              </Link>
              <div className="project-info">
                <div>
                  <Link to={"/app/p/" + p.id}>
                    <h3>{p.title}</h3>
                  </Link>
                  <p>
                    {date(p.updated_at)} <span>·</span> {p.version_count || 0}{" "}
                    version{p.version_count === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="project-actions">
                  <button
                    className="icon-button"
                    aria-label={"Rename " + p.title}
                    onClick={() => {
                      setTitle(p.title);
                      setDialog({ project: p, action: "rename" });
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={"Delete " + p.title}
                    onClick={() => setDialog({ project: p, action: "delete" })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {query.hasNextPage && (
        <button
          className="button centered"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Loading…" : "Load more projects"}
        </button>
      )}
      {dialog && (
        <Modal
          title={
            dialog.action === "delete"
              ? "Delete this project?"
              : "Give it a new name"
          }
          onClose={() => setDialog(null)}
        >
          {dialog.action === "delete" ? (
            <p>
              “{dialog.project.title}”, its screenshots, all versions, and
              shared links will be permanently deleted.
            </p>
          ) : (
            <label>
              Project name
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={100}
                autoFocus
              />
            </label>
          )}
          <div className="modal-actions">
            <button className="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              className={
                "button " + (dialog.action === "delete" ? "danger" : "primary")
              }
              disabled={busy || (!title.trim() && dialog.action === "rename")}
              onClick={mutate}
            >
              {busy
                ? "Saving…"
                : dialog.action === "delete"
                  ? "Delete project"
                  : "Save name"}
            </button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}
const maxScreenshots = 4;

function ScreenshotPreview({
  file,
  primary = false,
}: {
  file: File;
  primary?: boolean;
}) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview ? (
    <img src={preview} alt={primary ? "Your uploaded screenshot" : ""} />
  ) : null;
}
export function NewProject() {
  const { user, config, notify, pendingDrop } = useApp(),
    nav = useNavigate(),
    client = useQueryClient();
  const [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [operation, setOperation] = useState<"sample" | "create" | null>(null),
    [typescript, setTypescript] = useState(false),
    [responsive, setResponsive] = useState(true),
    [instruction, setInstruction] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const busy = operation !== null;
  const file = files[0];
  const full = files.length === maxScreenshots;
  const select = useCallback(
    (batch: File[]) => {
      if (busy || !batch.length) return;
      if (files.length + batch.length > maxScreenshots) {
        setError(
          `Choose up to ${maxScreenshots} screenshots per project. Remove a screenshot to make room.`,
        );
        return;
      }
      for (const candidate of batch) {
        const message = validateImage(candidate);
        if (message) {
          setError(candidate.name + " — " + message);
          return;
        }
      }
      setError("");
      setFiles([...files, ...batch]);
    },
    [files, busy],
  );
  useEffect(() => {
    const drop = pendingDrop.current;
    pendingDrop.current = null;
    if (drop && drop.owner === user?.id) select(drop.files);
  }, [pendingDrop, select, user?.id]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const batch = Array.from(e.clipboardData?.files || []);
      if (batch.length) {
        e.preventDefault();
        select(batch);
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [select]);
  async function addSample() {
    setOperation("sample");
    try {
      const sample = await sampleImage();
      select([sample]);
      notify("Sample screenshot added.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOperation(null);
    }
  }
  async function create() {
    if (!file || busy) return;
    setOperation("create");
    setError("");
    try {
      const form = new FormData();
      for (const screenshot of files) form.append("image", screenshot);
      form.append(
        "title",
        file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[-_]/g, " ")
          .trim()
          .slice(0, 100) || "Untitled project",
      );
      const p = await api<{ id: string }>("/projects", {
        method: "POST",
        body: form,
      });
      await client.invalidateQueries({ queryKey: ["projects"] });
      nav("/app/p/" + p.id, {
        state: { instruction, options: { typescript, responsive } },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOperation(null);
    }
  }
  return (
    <Shell title="New project" onFiles={select}>
      <PageHeading
        eyebrow="LET’S MAKE SOMETHING"
        title="It starts with a screenshot."
        description="Add up to four related pages or states. The first screenshot is the primary view."
      />
      <div className="upload-layout">
        <section className="upload-card">
          <div className="card-heading">
            <span>
              <span className="number-chip">1</span> Screenshots ({files.length}
              /{maxScreenshots})
            </span>
            <span className="subtle">PNG, JPG, or WebP</span>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            disabled={busy || full}
            aria-label="Screenshot file"
            tabIndex={-1}
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              select(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <button
            className={"dropzone " + (file ? "has-image" : "")}
            disabled={busy || full}
            onClick={() => input.current?.click()}
          >
            {file ? (
              <>
                <ScreenshotPreview file={file} primary />
                <span className="replace-image">
                  {full ? (
                    "All four screenshots added"
                  ) : (
                    <>
                      <ImagePlus size={15} /> Add more screenshots
                    </>
                  )}
                </span>
              </>
            ) : (
              <>
                <span className="upload-illustration">
                  <ImagePlus size={36} />
                  <span>
                    <Plus size={13} />
                  </span>
                </span>
                <strong>Drop your inspiration here</strong>
                <span>
                  or <u>browse files</u> to get started
                </span>
                <small>
                  5 MB each · Paste with <kbd>⌘ / Ctrl V</kbd>
                </small>
              </>
            )}
          </button>
          {files.map((screenshot, index) => (
            <div className="file-meta screenshot-row" key={index}>
              <span>
                {index === 0 ? (
                  <strong>Primary</strong>
                ) : (
                  <ScreenshotPreview file={screenshot} />
                )}
                <span>{screenshot.name}</span>
              </span>
              <span>
                {(screenshot.size / 1024).toFixed(0)} KB{" "}
                <button
                  className="icon-button"
                  disabled={busy}
                  aria-label={"Remove " + screenshot.name}
                  onClick={() => {
                    setFiles(files.filter((_, i) => i !== index));
                    setError("");
                  }}
                >
                  <X size={14} />
                </button>
              </span>
            </div>
          ))}
          <ErrorMessage error={error} />
          <div className="upload-privacy">
            <ShieldCheck size={16} />
            <p>
              Your screenshots are private. When using AI generation, they’re
              processed by our AI provider to create your component.
            </p>
          </div>
        </section>
        <aside className="options-card">
          <div className="card-heading">
            <span>
              <span className="number-chip">2</span> Make it yours
            </span>
          </div>
          <label>
            Output format
            <div className="segmented">
              <button
                className={!typescript ? "selected" : ""}
                onClick={() => setTypescript(false)}
              >
                React · JSX
              </button>
              <button
                className={typescript ? "selected" : ""}
                onClick={() => setTypescript(true)}
              >
                React · TSX
              </button>
            </div>
          </label>
          <div className="toggle-row">
            <div>
              <strong>Make it responsive</strong>
              <p>Good on every screen.</p>
            </div>
            <button
              role="switch"
              aria-checked={responsive}
              aria-label="Make it responsive"
              className={"switch " + (responsive ? "on" : "")}
              onClick={() => setResponsive(!responsive)}
            >
              <span />
            </button>
          </div>
          <label>
            Anything else? <span className="optional">Optional</span>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Use a softer color palette, add a little breathing room…"
              maxLength={1000}
              rows={4}
            />
          </label>
          {config?.provider === "fake" && (
            <div className="sample-notice">
              <Sparkles size={16} />
              <p>
                <strong>You’re in sample mode.</strong> The built-in generator
                returns an example design. Configure Gemini on the server to
                recreate your own screenshots.
              </p>
            </div>
          )}
          <button
            onClick={create}
            disabled={!file || busy}
            className="button primary full"
          >
            {operation === "create"
              ? "Creating your project…"
              : "Create project"}
            <ArrowRight size={16} />
          </button>
          <p className="micro centered-text">
            You can generate and refine in the workspace.
          </p>
        </aside>
      </div>
      <section className="sample-pick">
        <div>
          <span className="eyebrow">JUST EXPLORING?</span>
          <h2>Borrow a little inspiration.</h2>
          <p>Try this sample to get a feel for the flow.</p>
          <button
            className="text-button"
            disabled={busy || full}
            onClick={addSample}
          >
            {operation === "sample"
              ? "Preparing sample…"
              : "Use sample screenshot"}{" "}
            <ArrowRight size={15} />
          </button>
        </div>
        <button
          className="sample-thumbnail"
          aria-label="Use form and field sample screenshot"
          disabled={busy || full}
          onClick={addSample}
        >
          <StudioSample compact />
        </button>
        <span className="sample-pick-label">
          form & field
          <br />
          <small>Creative studio · Landing page</small>
        </span>
      </section>
    </Shell>
  );
}
export function SettingsPage() {
  const { user, usage, config, notify, endSession } = useApp();
  const [dialog, setDialog] = useState(false),
    [confirmation, setConfirmation] = useState(""),
    [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState(""),
    [busy, setBusy] = useState(false);
  const download = useRef<AbortController | null>(null);
  useEffect(() => () => download.current?.abort(), []);
  async function exportData() {
    if (!user || download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setExporting(true);
    setExportError("");
    try {
      const { downloadAccount } = await import("./account-archive");
      await downloadAccount(user.id, controller.signal);
      notify("Your data download has started.");
    } catch (error) {
      if (!controller.signal.aborted)
        setExportError(
          error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : "Couldn’t download your data. Check your connection and try again.",
        );
    } finally {
      download.current = null;
      setExporting(false);
    }
  }
  return (
    <Shell title="Settings">
      <PageHeading
        eyebrow="A SPACE THAT’S YOURS"
        title="Workspace settings."
        description="Your profile, your plan, and your data."
      />
      <div className="settings-stack grid-cols-1">
        <section className="settings-card">
          <h2>Your profile</h2>
          <div className="settings-profile">
            <span className="avatar large shrink-0">{user?.name[0]}</span>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <strong>{user?.name}</strong>
              <p>{user?.email}</p>
            </div>
            <span className="ml-auto hidden sm:inline">
              <span className="pill">Personal workspace</span>
            </span>
          </div>
        </section>
        <section className="settings-card">
          <h2>A little creative energy</h2>
          <div className="settings-usage">
            <div>
              <strong>
                {usage?.used} <span>/ {usage?.limit}</span>
              </strong>
              <p>generations used today</p>
            </div>
            <span className="pill">Free plan</span>
          </div>
          <div className="meter">
            <span
              style={{
                width: `${((usage?.used || 0) / (usage?.limit || 10)) * 100}%`,
              }}
            />
          </div>
          <p className="subtle">
            Resets {usage ? new Date(usage.resetsAt).toLocaleString() : ""}.
            Failed and canceled generations don’t use credits.
          </p>
          {config?.provider === "fake" && (
            <p className="sample-notice">
              Sample provider active. A server-side Gemini API key enables real
              screenshot generation.
            </p>
          )}
        </section>
        <section className="settings-card">
          <h2>Your data belongs to you</h2>
          <p>
            Download a ZIP with your profile, projects, generation history,
            feedback and private screenshots.
          </p>
          <ErrorMessage error={exportError} />
          <button
            className="button mt-3 mb-5 min-h-11"
            onClick={exportData}
            disabled={exporting || !user}
            aria-busy={exporting}
          >
            <Download size={15} aria-hidden="true" />
            {exporting ? "Preparing ZIP…" : "Download my data"}
          </button>
          <p>
            Deleting your account permanently removes your projects, images,
            versions and shared links.
          </p>
          <button
            className="button danger-outline mt-3 min-h-11"
            disabled={exporting}
            onClick={() => {
              setConfirmation("");
              setDialog(true);
            }}
          >
            <Trash2 size={15} aria-hidden="true" /> Delete account
          </button>
        </section>
      </div>
      {dialog && (
        <Modal title="Delete your account?" onClose={() => setDialog(false)}>
          <p>
            This permanently removes all your projects, versions, screenshots,
            and shares. Type DELETE to confirm.
          </p>
          <label>
            Confirmation
            <input
              name="confirmation"
              autoComplete="off"
              spellCheck={false}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="DELETE"
            />
          </label>
          <div className="modal-actions">
            <button className="button" onClick={() => setDialog(false)}>
              Keep account
            </button>
            <button
              className="button danger"
              disabled={confirmation !== "DELETE" || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/me", json({ confirmation }, "DELETE"));
                  endSession();
                  location.replace("/");
                } catch (e) {
                  notify((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              {busy ? "Deleting…" : "Delete everything"}
            </button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}
export function SharedPage() {
  const { token } = useParams(),
    { notify } = useApp();
  const [tab, setTab] = useState("preview"),
    [report, setReport] = useState(false),
    [reason, setReason] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState("");
  const q = useQuery({
    queryKey: ["share", token],
    queryFn: () =>
      api<{
        title: string;
        code: string;
        createdAt: string;
      }>("/public/shares/" + token),
    retry: false,
  });
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.append(meta);
    return () => meta.remove();
  }, []);
  return (
    <main className="shared-page">
      <header className="shared-header">
        <Link to="/" className="brand">
          <Mark />
          shot2react.
        </Link>
        <span>A little idea, shared with you.</span>
        <Link className="button primary" to="/app/new">
          Make your own <ArrowUpRight size={15} />
        </Link>
      </header>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <Empty
          title="This link is no longer available"
          description="It may have been revoked, or the project may have been removed."
        >
          <Link className="button" to="/">
            Back to Shot2React
          </Link>
        </Empty>
      ) : (
        q.data && (
          <>
            <div className="shared-info">
              <div>
                <h1>{q.data.title}</h1>
                <p>
                  {new Date(q.data.createdAt).toLocaleDateString()} · Read-only
                </p>
              </div>
              <span className="pill">
                <Sparkles size={14} /> AI-generated preview
              </span>
              <button className="text-button" onClick={() => setReport(true)}>
                <Flag size={14} /> Report
              </button>
            </div>
            <div className="preview-toolbar">
              <div className="preview-tabs">
                <button
                  className={tab === "preview" ? "active" : ""}
                  onClick={() => setTab("preview")}
                >
                  Preview
                </button>
                <button
                  className={tab === "code" ? "active" : ""}
                  onClick={() => setTab("code")}
                >
                  Code
                </button>
              </div>
              <button
                className="button small"
                onClick={() =>
                  copy(q.data!.code)
                    .then(() => notify("Code copied."))
                    .catch(() =>
                      notify(
                        "Clipboard unavailable. Select the code to copy it.",
                      ),
                    )
                }
              >
                <Copy size={14} /> Copy code
              </button>
            </div>
            <div className="shared-preview">
              {tab === "code" ? (
                <pre
                  className="source-code"
                  tabIndex={0}
                  role="region"
                  aria-label="Shared component source code"
                >
                  {q.data.code}
                </pre>
              ) : (
                <Suspense fallback={<Loading />}>
                  <Preview code={q.data.code} typescript={true} />
                </Suspense>
              )}
            </div>
          </>
        )
      )}
      {report && (
        <Modal title="Report this preview" onClose={() => setReport(false)}>
          <p>Tell us what’s wrong. Reports are saved for review.</p>
          <label>
            Reason
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={5}
              maxLength={1000}
              rows={4}
              placeholder="Describe the issue…"
            />
          </label>
          <ErrorMessage error={error} />
          <div className="modal-actions">
            <button className="button" onClick={() => setReport(false)}>
              Cancel
            </button>
            <button
              className="button primary"
              disabled={reason.trim().length < 5 || sending}
              onClick={async () => {
                setSending(true);
                try {
                  await api(
                    "/public/shares/" + token + "/report",
                    json({ reason }),
                  );
                  setReport(false);
                  notify("Report submitted. Thank you.");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setSending(false);
                }
              }}
            >
              Submit report
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
