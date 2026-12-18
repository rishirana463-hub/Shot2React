import {
  useState,
  useEffect,
  useRef,
  useCallback,
  lazy,
  Suspense,
} from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { diffLines } from "diff";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Code2,
  Monitor,
  Tablet,
  Smartphone,
  Sun,
  Moon,
  Share2,
  Download,
  Copy,
  Check,
  ChevronDown,
  Clock,
  RotateCcw,
  GitCompare,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Square,
  ImagePlus,
  ExternalLink,
  Link2,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import type { Project, Version, GenerationOptions } from "@shot2react/shared";
import { SSEParser } from "@shot2react/shared";
import { Shell, Modal, Loading, ErrorMessage, Empty } from "./components";
import { useApp } from "./context";
import { api, json, copy, exportProject, date } from "./lib";
const Preview = lazy(() => import("./preview"));
export function Workspace() {
  const { projectId } = useParams(),
    location = useLocation(),
    { config, usage, refresh, notify } = useApp(),
    client = useQueryClient();
  const query = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api<Project>("/projects/" + projectId),
  });
  const project = query.data;
  const [selected, setSelected] = useState<number | null>(null),
    [tab, setTab] = useState("preview"),
    [instruction, setInstruction] = useState(
      (location.state as any)?.instruction || "",
    ),
    [options, setOptions] = useState<GenerationOptions>(
      (location.state as any)?.options || {
        typescript: false,
        responsive: true,
      },
    ),
    [streaming, setStreaming] = useState(false),
    [stream, setStream] = useState(""),
    [stage, setStage] = useState(""),
    [sourcePath, setSourcePath] = useState(""),
    [error, setError] = useState(""),
    [previewFailure, setPreviewFailure] = useState<{
      versionId: string;
      message: string;
    } | null>(null),
    [viewport, setViewport] = useState(1280),
    [dark, setDark] = useState(false),
    [leftWidth, setLeftWidth] = useState(340),
    [dialog, setDialog] = useState<
      "share" | "diff" | "rename" | "feedback" | null
    >(null),
    [title, setTitle] = useState(""),
    [compare, setCompare] = useState(0),
    [compareTo, setCompareTo] = useState(0),
    [rating, setRating] = useState(1),
    [comment, setComment] = useState(""),
    [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null),
    streamRef = useRef<HTMLPreElement>(null);
  const versions = project?.versions || [],
    version = versions.find((v) => v.version_no === selected) || versions[0];
  const atLimit = !!usage && usage.used >= usage.limit;
  const sources = version?.files;
  const activePath =
    sources && Object.hasOwn(sources, sourcePath)
      ? sourcePath
      : version?.options.typescript
        ? "App.tsx"
        : "App.jsx";
  const source = sources?.[activePath] ?? version?.code;
  useEffect(() => {
    if (version) setOptions(version.options);
  }, [version?.id]);
  const previewError =
    previewFailure?.versionId === version?.id
      ? previewFailure?.message || ""
      : "";
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (streaming && streamRef.current)
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
  }, [stream, streaming]);
  const reload = async () => {
    await client.invalidateQueries({ queryKey: ["project", projectId] });
    await refresh();
  };
  async function start(override?: string, generationOptions = options) {
    if (abort.current || streaming || atLimit) return;
    setError("");
    setStream("");
    setStage("Starting generation…");
    setSourcePath("");
    setStreaming(true);
    setTab("code");
    const controller = new AbortController();
    abort.current = controller;
    let done = false;
    try {
      const response = await fetch(
        "/api/projects/" + projectId + "/generations",
        {
          ...json({
            instruction: override ?? instruction,
            baseVersionNo: version?.version_no,
            options: generationOptions,
          }),
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error?.message || "Generation could not start.");
      }
      if (!response.body)
        throw new Error("Streaming is not available in this browser.");
      const reader = response.body.getReader(),
        decoder = new TextDecoder(),
        parser = new SSEParser();
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        for (const event of parser.push(
          decoder.decode(chunk.value, { stream: true }),
        )) {
          if (event.event === "start")
            void client.invalidateQueries({ queryKey: ["me"] });
          if (event.event === "reset") setStream("");
          if (event.event === "stage") setStage(event.data.text);
          if (event.event === "delta") setStream((s) => s + event.data.text);
          if (event.event === "error") throw new Error(event.data.message);
          if (event.event === "done") {
            done = true;
            setSelected(event.data.versionNo);
            setInstruction("");
            setPreviewFailure(null);
            setTab("preview");
          }
        }
      }
      if (!done)
        throw new Error(
          "The stream ended early. Check your versions and usage before retrying.",
        );
      await reload();
      notify("A new version, saved to your library.");
    } catch (e) {
      if (controller.signal.aborted) {
        notify("Generation stopped. Refreshing your versions and usage.");
      } else setError((e as Error).message);
      await reload();
    } finally {
      setStreaming(false);
      abort.current = null;
    }
  }
  const handlePreviewError = useCallback(
    (message: string) => {
      if (version) setPreviewFailure({ versionId: version.id, message });
    },
    [version?.id],
  );
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (query.isLoading)
    return (
      <Shell title="Workspace">
        <Loading />
      </Shell>
    );
  if (query.error || !project)
    return (
      <Shell title="Workspace">
        <Empty
          title="We couldn’t open that project"
          description={
            query.error?.message || "This project may have been removed."
          }
        >
          <Link to="/app" className="button">
            Back to library
          </Link>
        </Empty>
      </Shell>
    );
  return (
    <Shell title={project.title} wide>
      <div className="workspace-heading">
        <div className="workspace-title">
          <Link to="/app" className="icon-button" aria-label="Back to library">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1>
              {project.title}
              <button
                className="icon-button"
                aria-label="Rename project"
                onClick={() => {
                  setTitle(project.title);
                  setDialog("rename");
                }}
              >
                <Pencil size={13} />
              </button>
            </h1>
            <span>
              <span className="green-dot" />{" "}
              {streaming ? "Creating your next version…" : "All changes saved"}{" "}
              <span className="separator">/</span> React + Tailwind
            </span>
          </div>
        </div>
        <div className="workspace-actions">
          <button
            className="button"
            disabled={!version || streaming}
            onClick={() => setDialog("share")}
          >
            <Share2 size={15} /> Share
          </button>
          <button
            className="button primary"
            disabled={!version || streaming || busy}
            onClick={() =>
              action(async () => {
                await exportProject(version!, project.title);
                notify("Your starter project is ready.");
              })
            }
          >
            <Download size={15} /> Export{" "}
            <span className="hide-small">project</span>
          </button>
        </div>
      </div>
      <div
        className="workspace-layout"
        style={{
          gridTemplateColumns: `minmax(280px, ${leftWidth}px) 8px minmax(0,1fr)`,
        }}
      >
        <section className="workspace-left">
          <div className="reference-section">
            <div className="panel-label">
              <ImagePlus size={14} /> THE STARTING POINT <span>Screenshot</span>
            </div>
            <a
              className="reference-image"
              href={"/api/projects/" + project.id + "/image"}
              target="_blank"
              rel="noreferrer"
            >
              <img
                src={"/api/projects/" + project.id + "/image"}
                alt="Original reference screenshot"
              />
              <span>
                <ExternalLink size={13} /> View original
              </span>
            </a>
            <p className="reference-size">
              {project.image_width} × {project.image_height}{" "}
              <span>Private · Only you</span>
            </p>
          </div>
          <div className="version-section">
            <div className="panel-label">
              <Clock size={14} /> YOUR ITERATIONS{" "}
              <span>{versions.length} saved</span>
            </div>
            {!versions.length ? (
              <div className="versions-empty">
                <span className="empty-timeline-dot" />
                <p>
                  A starting point, waiting to happen.
                  <br />
                  <span>Your versions will appear here.</span>
                </p>
              </div>
            ) : (
              <div className="version-list">
                {versions.map((v, i) => (
                  <button
                    key={v.id}
                    aria-pressed={version?.id === v.id}
                    title={v.instruction || "Initial generation"}
                    className={
                      "version-item " + (version?.id === v.id ? "selected" : "")
                    }
                    disabled={streaming}
                    onClick={() => {
                      setSelected(v.version_no);
                      setOptions(v.options);
                      setPreviewFailure(null);
                    }}
                  >
                    <span className="version-dot">
                      {version?.id === v.id ? <Check size={10} /> : null}
                    </span>
                    <span>
                      <strong>
                        Version {v.version_no}
                        {i === 0 && <small>Latest</small>}
                      </strong>
                      <span>{v.instruction || "The first spark"}</span>
                      <small>
                        {date(v.created_at)} ·{" "}
                        {v.options.typescript ? "TSX" : "JSX"} ·{" "}
                        {v.options.responsive ? "Responsive" : "Fixed layout"}
                      </small>
                    </span>
                    <ChevronDown size={13} />
                  </button>
                ))}
              </div>
            )}
            {version && (
              <div className="version-tools">
                <button
                  className="text-button"
                  disabled={versions.length < 2 || streaming}
                  onClick={() => {
                    setCompare(
                      versions.find((v) => v.id !== version.id)?.version_no ||
                        0,
                    );
                    setDialog("diff");
                    setCompareTo(version.version_no);
                  }}
                >
                  <GitCompare size={13} /> Compare
                </button>
                <button
                  className="text-button"
                  disabled={streaming || busy}
                  onClick={() =>
                    action(async () => {
                      await api(
                        "/projects/" + project.id + "/restore",
                        json({ versionNo: version.version_no }),
                      );
                      setSelected(null);
                      await reload();
                      notify("Restored as a new version.");
                    })
                  }
                >
                  <RotateCcw size={13} /> Restore
                </button>
              </div>
            )}
          </div>
          <div className="composer">
            <div className="composer-label">
              <Sparkles size={15} />
              {version
                ? "Where should we take it next?"
                : "Let’s bring it to life."}
            </div>
            <textarea
              aria-label="Generation instructions"
              placeholder={
                version
                  ? "Make the background darker, add a little breathing room…"
                  : "Any finishing touches? Add your instructions here…"
              }
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              maxLength={1000}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void start();
                }
              }}
            />
            <div className="composer-options">
              <select
                aria-label="Output format"
                value={options.typescript ? "tsx" : "jsx"}
                disabled={streaming}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    typescript: e.target.value === "tsx",
                  })
                }
              >
                <option value="jsx">React · JSX</option>
                <option value="tsx">React · TSX</option>
              </select>
              <label>
                <input
                  type="checkbox"
                  checked={options.responsive}
                  disabled={streaming}
                  onChange={(e) =>
                    setOptions({ ...options, responsive: e.target.checked })
                  }
                />{" "}
                Responsive
              </label>
            </div>
            {config?.provider === "gemini" && (
              <div className="composer-options">
                <label htmlFor="fidelity">Generation mode</label>
                <select
                  id="fidelity"
                  disabled={streaming}
                  value={options.fidelity ?? "fast"}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      fidelity: e.target.value === "high" ? "high" : "fast",
                    })
                  }
                >
                  <option value="fast">Fast</option>
                  <option value="high">High fidelity</option>
                </select>
              </div>
            )}
            <ErrorMessage error={error} />
            {atLimit && (
              <div className="error-message">
                Daily limit reached. Resets{" "}
                {new Date(usage!.resetsAt).toLocaleString()}.
              </div>
            )}
            <div className="composer-bottom">
              <span>
                {config?.provider === "fake"
                  ? "Sample mode"
                  : "Powered by Gemini"}{" "}
                <span>·</span> {usage ? usage.limit - usage.used : 10} left
              </span>
              {streaming ? (
                <button
                  className="button stop-button"
                  onClick={() => abort.current?.abort()}
                >
                  <Square size={13} /> Stop
                </button>
              ) : (
                <button
                  className="button primary"
                  disabled={atLimit}
                  onClick={() => start()}
                >
                  <Sparkles size={14} />
                  {version ? "Refine" : "Generate"}
                  <ArrowUp size={16} />
                </button>
              )}
            </div>
            <div className="keyboard-hint">
              ⌘ / Ctrl + Enter to {version ? "refine" : "generate"}
            </div>
            {config?.provider === "fake" && (
              <p className="workspace-sample-note">
                Sample mode returns a preset design. Try “make it darker” or
                “make it lighter”.
              </p>
            )}
          </div>
        </section>
        <div
          className="panel-resizer"
          role="separator"
          tabIndex={0}
          aria-label="Resize workspace panels"
          aria-orientation="vertical"
          aria-valuenow={leftWidth}
          aria-valuemin={280}
          aria-valuemax={520}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setLeftWidth((w) =>
                Math.max(
                  280,
                  Math.min(520, w + (e.key === "ArrowRight" ? 20 : -20)),
                ),
              );
            }
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setLeftWidth((w) =>
                Math.max(280, Math.min(520, w + e.movementX)),
              );
          }}
          onPointerUp={(e) =>
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        >
          <span />
        </div>
        <section className="workspace-right">
          <div className="preview-toolbar">
            <div className="preview-tabs">
              <button
                className={tab === "preview" ? "active" : ""}
                onClick={() => setTab("preview")}
              >
                <Monitor size={14} /> Preview
              </button>
              <button
                className={tab === "code" ? "active" : ""}
                onClick={() => setTab("code")}
              >
                <Code2 size={14} /> Code
              </button>
            </div>
            <div className="preview-controls">
              <div className="viewport-switcher">
                {[
                  [375, Smartphone, "Mobile"],
                  [768, Tablet, "Tablet"],
                  [1280, Monitor, "Desktop"],
                ].map(([n, Icon, label]) => {
                  const I = Icon as typeof Monitor;
                  return (
                    <button
                      key={n as number}
                      className={
                        "icon-button " + (viewport === n ? "selected" : "")
                      }
                      title={`${label} · ${n}px`}
                      aria-label={`${label} viewport`}
                      aria-pressed={viewport === n}
                      onClick={() => setViewport(n as number)}
                    >
                      <I size={15} />
                    </button>
                  );
                })}
              </div>
              <span className="control-divider" />
              <button
                className="icon-button"
                aria-label={
                  dark ? "Light preview background" : "Dark preview background"
                }
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              {tab === "code" && (
                <button
                  className="icon-button"
                  aria-label="Copy code"
                  disabled={!version || streaming}
                  onClick={() =>
                    copy(source!)
                      .then(() => notify("Source copied."))
                      .catch(() =>
                        notify(
                          "Clipboard unavailable. Select the code to copy it.",
                        ),
                      )
                  }
                >
                  <Copy size={15} />
                </button>
              )}
            </div>
          </div>
          {streaming && tab === "preview" ? (
            <div className="generation-skeleton">
              <span className="spark-orbit">
                <Sparkles size={28} />
              </span>
              <h2>{stage}</h2>
              <p>
                Your component is taking shape. Switch to Code to follow along.
              </p>
              <div className="skeleton-layout">
                <div />
                <div />
                <div />
                <div />
              </div>
            </div>
          ) : tab === "code" ? (
            <div className="code-panel">
              <div className="code-file">
                <Code2 size={14} />
                {sources && !streaming ? (
                  <select
                    aria-label="Source file"
                    value={activePath}
                    onChange={(e) => setSourcePath(e.target.value)}
                  >
                    {Object.keys(sources).map((file) => (
                      <option key={file}>{file}</option>
                    ))}
                  </select>
                ) : options.typescript ? (
                  "App.tsx"
                ) : (
                  "App.jsx"
                )}
                <span>
                  {streaming
                    ? stage
                    : version
                      ? "Read-only source"
                      : "Your code will appear here"}
                </span>
              </div>
              <pre
                className="source-code"
                ref={streamRef}
                tabIndex={0}
                role="region"
                aria-label="Component source code"
              >
                {streaming
                  ? stream || stage
                  : source ||
                    "// Your next idea starts with a screenshot.\n// Click Generate to create your first component."}
                {streaming && <span className="code-cursor">▍</span>}
              </pre>
            </div>
          ) : version ? (
            <div className={"preview-canvas " + (dark ? "dark" : "")}>
              <div className="viewport-label">
                {viewport}px <span>·</span> Live preview
              </div>
              <div
                className="preview-scroll"
                tabIndex={0}
                role="region"
                aria-label="Preview viewport"
              >
                <div
                  className="preview-device"
                  style={{ width: viewport, flexShrink: 0 }}
                >
                  <Suspense fallback={<Loading />}>
                    <Preview
                      key={version.id}
                      code={version.code}
                      typescript={version.options.typescript}
                      onError={handlePreviewError}
                    />
                  </Suspense>
                </div>
              </div>
            </div>
          ) : (
            <div className="preview-blank">
              <div className="empty-preview-art">
                <span className="art-image">
                  <ImagePlus size={35} />
                </span>
                <span className="art-connector">······</span>
                <span className="art-code">
                  <Code2 size={35} />
                </span>
                <span className="art-spark">✳</span>
              </div>
              <span className="eyebrow">A BLANK CANVAS, FOR NOW</span>
              <h2>
                Something good
                <br />
                is about to take shape.
              </h2>
              <p>
                Your screenshot is ready. Hit Generate
                <br />
                and watch the pixels become possibilities.
              </p>
              <span className="preview-tech">
                ⚛ React <span>+</span> ≈ Tailwind CSS
              </span>
            </div>
          )}
          {version && previewError && !streaming && (
            <div className="preview-error">
              <ErrorMessage error={previewError} />
              <button
                className="button primary"
                disabled={atLimit}
                onClick={() =>
                  start(
                    ("Fix this preview error: " + previewError).slice(0, 1000),
                    version.options,
                  )
                }
              >
                <Sparkles size={14} /> Fix with AI
              </button>
            </div>
          )}
          <footer className="preview-footer">
            <span>
              <ShieldCheckSmall /> Runs in an isolated sandbox
            </span>
            {version && !streaming && (
              <div>
                <span>How’s this version?</span>
                <button
                  className={
                    "icon-button " + (version.rating === 1 ? "rated" : "")
                  }
                  aria-label="Rate thumbs up"
                  onClick={() => {
                    setRating(1);
                    setComment(version.comment || "");
                    setDialog("feedback");
                  }}
                >
                  <ThumbsUp size={13} />
                </button>
                <button
                  className={
                    "icon-button " + (version.rating === -1 ? "rated" : "")
                  }
                  aria-label="Rate thumbs down"
                  onClick={() => {
                    setRating(-1);
                    setComment(version.comment || "");
                    setDialog("feedback");
                  }}
                >
                  <ThumbsDown size={13} />
                </button>
              </div>
            )}
          </footer>
        </section>
      </div>
      {dialog === "rename" && (
        <Modal title="Give it a new name" onClose={() => setDialog(null)}>
          <label>
            Project name
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
            />
          </label>
          <div className="modal-actions">
            <button className="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              className="button primary"
              disabled={busy || !title.trim()}
              onClick={() =>
                action(async () => {
                  await api(
                    "/projects/" + project.id,
                    json({ title }, "PATCH"),
                  );
                  await reload();
                  setDialog(null);
                })
              }
            >
              Save name
            </button>
          </div>
        </Modal>
      )}
      {dialog === "share" && version && (
        <Modal
          title="Good ideas are worth sharing."
          onClose={() => setDialog(null)}
        >
          <p>
            Share a read-only preview of{" "}
            <strong>version {version.version_no}</strong>. Your original
            screenshot stays private.
          </p>
          <button
            className="button primary full"
            disabled={busy}
            onClick={() =>
              action(async () => {
                const s = await api(
                  "/projects/" + project.id + "/shares",
                  json({ versionNo: version.version_no }),
                );
                await reload();
                await copy(locationOrigin() + "/s/" + s.token);
                notify("Share link created and copied.");
              })
            }
          >
            <Link2 size={16} /> Create & copy share link
          </button>
          <div className="share-list">
            {project.shares
              ?.filter((s) => !s.revoked_at)
              .map((s) => (
                <div key={s.id}>
                  <div>
                    <strong>Version {s.version_no}</strong>
                    <a href={"/s/" + s.token} target="_blank" rel="noreferrer">
                      Open preview <ArrowUpRight size={12} />
                    </a>
                  </div>
                  <button
                    className="icon-button"
                    aria-label={"Copy share for version " + s.version_no}
                    onClick={() =>
                      copy(locationOrigin() + "/s/" + s.token)
                        .then(() => notify("Link copied."))
                        .catch(() =>
                          notify("Copy the link from the preview address."),
                        )
                    }
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={"Revoke share for version " + s.version_no}
                    disabled={busy}
                    onClick={() =>
                      action(async () => {
                        await api("/shares/" + s.id, json({}, "DELETE"));
                        await reload();
                        notify("Shared link revoked.");
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
          </div>
          <div className="privacy-note">
            Anyone with the link can view and copy this version’s code. You can
            revoke access here anytime.
          </div>
        </Modal>
      )}
      {dialog === "diff" && version && (
        <Modal title="See what changed" onClose={() => setDialog(null)}>
          <div className="diff-heading">
            <label>
              Compare
              <select
                value={compare}
                aria-label="Compare"
                onChange={(e) => setCompare(Number(e.target.value))}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.version_no}>
                    Version {v.version_no}
                  </option>
                ))}
              </select>
            </label>
            <ArrowRight size={17} />
            <label>
              With
              <select
                value={compareTo}
                aria-label="With"
                onChange={(e) => setCompareTo(Number(e.target.value))}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.version_no}>
                    Version {v.version_no}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div
            className="diff-code"
            tabIndex={0}
            role="region"
            aria-label="Version differences"
          >
            {diffLines(
              versions.find((v) => v.version_no === compare)?.code || "",
              versions.find((v) => v.version_no === compareTo)?.code || "",
            ).map((part, i) => (
              <pre
                key={i}
                className={
                  part.added ? "diff-added" : part.removed ? "diff-removed" : ""
                }
              >
                {part.value
                  .split("\n")
                  .filter((line, n, a) => n < a.length - 1 || line)
                  .map((line, n) => (
                    <div key={n}>
                      <span>{part.added ? "+" : part.removed ? "−" : " "}</span>
                      {line}
                    </div>
                  ))}
              </pre>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "feedback" && version && (
        <Modal
          title={
            rating === 1 ? "A good starting point?" : "Help us make it better."
          }
          onClose={() => setDialog(null)}
        >
          <p>Your feedback helps us improve the next generation.</p>
          <label>
            A little more detail <span className="optional">Optional</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              rows={4}
              placeholder="What worked? What could be better?"
            />
          </label>
          <div className="modal-actions">
            <button className="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  await api(
                    "/generations/" + version.id + "/feedback",
                    json({ rating, comment }),
                  );
                  await reload();
                  setDialog(null);
                  notify("Feedback saved. Thank you.");
                })
              }
            >
              Save feedback
            </button>
          </div>
        </Modal>
      )}
    </Shell>
  );
}
const locationOrigin = () => window.location.origin;
function ShieldCheckSmall() {
  return (
    <svg
      width="12"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}
