import {
  useState,
  useLayoutEffect,
  useEffect,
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
import {
  ArrowRight,
  ArrowUpRight,
  ImagePlus,
  Sparkles,
  Plus,
  Search,
  Trash2,
  Pencil,
  Layers,
  ShieldCheck,
  Copy,
  Flag,
  X,
  Download,
} from "lucide-react";
import type { Project } from "@shot2react/shared";
import { validateImage, registration, credentials } from "@shot2react/shared";
import {
  Shell,
  PageHeading,
  Modal,
  Empty,
  ErrorMessage,
  Loading,
  Mark,
} from "./components";
import { useApp } from "./context";
import { api, json, date, copy } from "./lib";
import { PreviewPane } from "./PreviewPane";
import { fitUpload } from "./fit-upload";

import { Demo } from "./Home";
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
          <h1>On the record.</h1>
          <Demo />
        </div>
        <div className="auth-card">
          <Mark />
          <h2>{register ? "Create your workspace" : "Welcome back."}</h2>
          <p>
            {register
              ? "Save projects and export your first component."
              : "Sign in to continue editing your projects."}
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
function ProjectImage({ project }: { project: Project }) {
  const [hover, setHover] = useState(false);
  const [pinned, pin] = useState(false);
  const active = !!project.version_count && (hover || pinned);
  const latest = useQuery({
    queryKey: ["project", project.id],
    queryFn: () => api<Project>("/projects/" + project.id),
    enabled: active,
    staleTime: 15000,
  });
  const version = latest.data?.versions?.[0];
  return (
    <div
      className="proof-image"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <Link to={"/app/p/" + project.id} className="project-image">
        <img
          src={
            project.imageUrls?.[0] ?? "/api/projects/" + project.id + "/image"
          }
          alt={project.title + " screenshot"}
          loading="lazy"
        />
        {active && version && version.previewCode !== null && (
          <span
            aria-hidden="true"
            className="project-live"
            ref={(node) => {
              if (node) node.inert = true;
            }}
          >
            <PreviewPane
              code={version.previewCode ?? version.code}
              typescript={version.options.typescript}
            />
          </span>
        )}
        <span className="project-open">
          Open workspace <ArrowUpRight size={15} />
        </span>
      </Link>
      {!!project.version_count && (
        <button
          className="pin-preview"
          aria-label={"Preview " + project.title}
          aria-pressed={pinned}
          onClick={() => {
            setHover(false);
            pin(!pinned);
          }}
        >
          {latest.error && active
            ? "Preview unavailable"
            : active && version?.previewCode === null
              ? "Source only"
              : pinned
                ? "Close preview"
                : "Live preview"}
        </button>
      )}
    </div>
  );
}
export function Library() {
  const { notify } = useApp();
  const client = useQueryClient();
  const [search, setSearch] = useState(""),
    [sort, setSort] = useState("recent"),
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
    [string, string, string?],
    string | null
  >({
    queryKey:
      sort === "recent" ? ["projects", search] : ["projects", search, sort],
    placeholderData: (previous) => previous,
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
    queryFn: ({ pageParam }) =>
      api<{ projects: Project[]; nextCursor: string | null }>(
        "/projects?q=" +
          encodeURIComponent(search) +
          (sort === "name" ? "&sort=name" : "") +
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
  const positions = useRef(new Map<string, DOMRect>());
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    grid.current
      ?.querySelectorAll<HTMLElement>("[data-project]")
      .forEach((node) => {
        const key = node.dataset.project!;
        const rect = node.getBoundingClientRect();
        const last = positions.current.get(key);
        next.set(key, rect);
        if (
          node.animate &&
          !window.matchMedia("(prefers-reduced-motion:reduce)").matches &&
          (!last || last.x !== rect.x || last.y !== rect.y)
        ) {
          node.animate(
            [
              {
                transform: last
                  ? `translate(${last.x - rect.x}px,${last.y - rect.y}px)`
                  : "translateY(14px)",
                opacity: last ? 1 : 0,
              },
              { transform: "none", opacity: 1 },
            ],
            { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
        }
      });
    positions.current = next;
  }, [query.data]);
  const [optimistic, setOptimistic] = useState<{
    id: string;
    title: string;
  } | null>(null);
  async function mutate() {
    if (!dialog) return;
    setBusy(true);
    if (dialog.action === "rename") {
      setOptimistic({ id: dialog.project.id, title: title.trim() });
      setDialog(null);
    }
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
      setOptimistic(null);
      setBusy(false);
    }
  }
  return (
    <Shell title="My library">
      <PageHeading
        title="Project library"
        description="Open a project or drop a screenshot to start a new one."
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
        </label>
        <select
          className="sorter"
          aria-label="Sort projects"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="recent">Last updated</option>
          <option value="name">Name A–Z</option>
        </select>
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
                : "Upload a screenshot to generate your first React project."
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
            <Demo />
          </div>
        </div>
      ) : (
        <div ref={grid} className="project-grid" aria-busy={query.isFetching}>
          {projects.map((p) => (
            <article key={p.id} className="project-card" data-project={p.id}>
              <ProjectImage project={p} />
              <div className="project-info">
                <div>
                  <Link to={"/app/p/" + p.id}>
                    <h3>
                      {optimistic?.id === p.id ? optimistic.title : p.title}
                    </h3>
                  </Link>
                  <p>
                    {date(p.updated_at)} <span>·</span> {p.version_count || 0}{" "}
                    version{p.version_count === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="project-actions">
                  <button
                    disabled={busy}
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
                    disabled={busy}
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
const samples = [
  {
    name: "form & field",
    label: "Studio",
    description: "Creative studio · Landing page",
    file: "form-and-field.png",
    width: 1100,
    height: 800,
  },
  {
    name: "Pulse analytics",
    label: "Dashboard",
    description: "Revenue · Analytics dashboard",
    file: "dashboard-metrics.png",
    width: 1280,
    height: 800,
  },
];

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
  const { user, notify, pendingDrop, config } = useApp(),
    nav = useNavigate(),
    client = useQueryClient();
  const [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [operation, setOperation] = useState<"sample" | "create" | null>(null),
    [typescript, setTypescript] = useState(false),
    [responsive, setResponsive] = useState(true),
    [instruction, setInstruction] = useState("");
  const [sample, setSample] = useState(samples[0]);
  const [sampleError, setSampleError] = useState("");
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
    setSampleError("");
    try {
      const response = await fetch("/samples/" + sample.file);
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/png")
      )
        throw new Error("Invalid sample response");
      select([
        new File([await response.blob()], sample.file, { type: "image/png" }),
      ]);
      notify("Sample screenshot added.");
    } catch {
      setSampleError("Could not load the sample. Try again.");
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
      const upload = await fitUpload(files, config?.uploadBudget);
      for (const screenshot of upload) form.append("image", screenshot);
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
        eyebrow="New project"
        title="Load your frames."
        description="Add up to four related pages or states. The first screenshot is the primary view."
      />
      <div className="upload-layout">
        <section className="intake-card upload-card">
          <div className="card-heading">
            <h2>
              <span className="number-chip">1</span> Screenshots ({files.length}
              /{maxScreenshots})
            </h2>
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
        <section className="intake-card options-card">
          <div className="card-heading">
            <h2>
              <span className="number-chip">2</span> Output
            </h2>
          </div>
          <fieldset>
            <legend>Output format</legend>
            <div className="segmented">
              {["JSX", "TSX"].map((format) => (
                <label key={format}>
                  <input
                    type="radio"
                    className="sr-only"
                    name="format"
                    checked={typescript === (format === "TSX")}
                    onChange={() => setTypescript(format === "TSX")}
                  />
                  React · {format}
                </label>
              ))}
            </div>
          </fieldset>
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
          <label className="instructions">
            <span>
              Instructions <span className="optional">Optional</span>
            </span>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Use a softer color palette, add a little breathing room…"
              maxLength={1000}
              rows={4}
            />
          </label>
          <div className="create-action">
            <button
              onClick={create}
              disabled={!file || busy}
              className="button primary full"
            >
              {operation === "create"
                ? "Creating your project…"
                : "Create project"}
              <ArrowRight size={17} />
            </button>
            <p>You can generate and refine in the workspace.</p>
          </div>
        </section>
        <section className="intake-card sample-pick">
          <div className="sample-copy">
            <span className="eyebrow">Just exploring?</span>
            <h2>Borrow a little inspiration.</h2>
            <p>Choose a sample to try the workflow.</p>
            <fieldset disabled={busy || full}>
              <legend className="sr-only">Sample screenshot</legend>
              <div className="sample-choices">
                {samples.map((item) => (
                  <label key={item.file}>
                    <input
                      type="radio"
                      className="sr-only"
                      name="sample"
                      checked={item === sample}
                      onChange={() => {
                        setSampleError("");
                        setSample(item);
                      }}
                    />
                    <img
                      src={"/samples/" + item.file}
                      alt=""
                      width="40"
                      height="30"
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              className="button sample-action"
              disabled={busy || full}
              onClick={addSample}
            >
              {operation === "sample"
                ? "Preparing sample…"
                : "Use sample screenshot"}
              <ArrowRight size={17} />
            </button>
            <ErrorMessage error={sampleError} />
          </div>
          <figure>
            <button
              className="sample-thumbnail"
              aria-label={
                "Use " + sample.name.replace("&", "and") + " sample screenshot"
              }
              disabled={busy || full}
              onClick={addSample}
            >
              <img
                src={"/samples/" + sample.file}
                width={sample.width}
                height={sample.height}
                alt=""
              />
            </button>
            <figcaption aria-live="polite">
              <strong>{sample.name}</strong>
              <span>{sample.description}</span>
            </figcaption>
          </figure>
        </section>
      </div>
    </Shell>
  );
}
export function SettingsPage() {
  const { user, usage, notify, endSession } = useApp();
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
        eyebrow="Account"
        title="Settings"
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
          <h2>Daily generations</h2>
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
          Shot2React
        </Link>
        <span>Shared preview</span>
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
                <PreviewPane key={token} code={q.data.code} typescript />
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
