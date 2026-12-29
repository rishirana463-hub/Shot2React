import {
  useState,
  memo,
  useEffect,
  useRef,
  useCallback,
  lazy,
  Suspense,
} from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Comparison, History, References } from "./WorkspaceTools";
import "./workspace-tools.css";
import "./workspace-studio.css";
import { Scanner } from "./workspace-scan";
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
  Columns2,
  GalleryHorizontal,
  Clock,
  RotateCcw,
  GitCompare,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Square,
  Undo2,
  Link2,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import type {
  Project,
  Version,
  Region,
  DesignTokens,
  GenerationOptions,
} from "@shot2react/shared";
import { SSEParser } from "@shot2react/shared";
import { Shell, Modal, Loading, ErrorMessage, Empty } from "./components";
import { useApp } from "./context";
import { api, json, copy, date } from "./lib";
import { PreviewPane } from "./PreviewPane";
const ExportDialog = lazy(() => import("./ExportDialog"));
function LiveThumbnail({ version }: { version: Version }) {
  const target = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(!("IntersectionObserver" in window));
  useEffect(() => {
    const node = target.current;
    if (!node || !("IntersectionObserver" in window)) return;
    node.inert = true;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const code =
    version.previewCode === undefined ? version.code : version.previewCode;
  return (
    <span className="mini-frame" ref={target} aria-hidden="true">
      {visible && code && (
        <PreviewPane code={code} typescript={version.options.typescript} />
      )}
    </span>
  );
}
function Divider({
  label,
  width,
  min,
  max,
  resize,
}: {
  label: string;
  width: number;
  min: number;
  max: number;
  resize: (width: number) => void;
}) {
  const origin = useRef(0);
  const update = (value: number) => {
    const snap = [min, max, 340, 400, 480, 640].find(
      (n) => n >= min && n <= max && Math.abs(value - n) <= 10,
    );
    resize(Math.max(min, Math.min(max, snap ?? Math.round(value))));
  };
  return (
    <div
      role="separator"
      className="panel-resizer"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      onKeyDown={(e) => {
        const next = (
          {
            ArrowLeft: width - 20,
            ArrowRight: width + 20,
            Home: min,
            End: max,
          } as Record<string, number>
        )[e.key];
        if (next !== undefined) {
          e.preventDefault();
          update(next);
        }
      }}
      onPointerDown={(e) => {
        origin.current = e.clientX - width;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          update(e.clientX - origin.current);
      }}
    >
      <span />
    </div>
  );
}
const Source = memo(function Source({ text }: { text: string }) {
  // Render plain text nodes even for untrusted JSX. Cap highlighting for large files.
  if (text.length > 80000) return <>{text}</>;
  return (
    <>
      {text
        .split(
          /("[^"\n]*"|'[^'\n]*'|\b(?:import|export|from|default|function|const|let|return|if|else|type|interface)\b|<\/?[A-Za-z][\w.]*)/g,
        )
        .map((part, i) =>
          i % 2 === 0 ? (
            part
          ) : (
            <span
              key={i}
              className={
                part.startsWith("<")
                  ? "syntax-blue"
                  : /^['"]/.test(part)
                    ? "syntax-green"
                    : "syntax-purple"
              }
            >
              {part}
            </span>
          ),
        )}
    </>
  );
});

const LineSource = memo(function LineSource({
  text,
  writing = false,
}: {
  text: string;
  writing?: boolean;
}) {
  if (text.length > 80000 || text.split("\n", 4001).length > 4000)
    return (
      <>
        {text}
        {writing && <i className="code-cursor" />}
      </>
    );
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) => (
        <span
          key={i}
          className="source-line"
          data-line={i + 1}
          data-tag={/<[a-z]/.test(line) || undefined}
        >
          <Source text={line} />
          {i < lines.length - 1 ? (
            "\n"
          ) : writing ? (
            <i className="code-cursor" />
          ) : null}
        </span>
      ))}
    </>
  );
});

function useLineInspector(
  sourceRef: React.RefObject<HTMLPreElement>,
  device: React.RefObject<HTMLDivElement>,
  linked: boolean,
  source?: string,
): React.HTMLAttributes<HTMLPreElement> {
  const current = useRef<HTMLElement | null>(null);
  const frame = () =>
    device.current?.querySelector<HTMLIFrameElement>(".sp-preview iframe");
  const mark = (node: HTMLElement | null, send: boolean) => {
    if (node === current.current) return;
    current.current?.removeAttribute("data-inspected");
    current.current = node;
    if (node) {
      node.dataset.inspected = "";
      const panel = sourceRef.current;
      if (
        !send &&
        panel &&
        (node.offsetTop < panel.scrollTop ||
          node.offsetTop > panel.scrollTop + panel.clientHeight - 22)
      )
        panel.scrollTop = node.offsetTop - 20;
    }
    if (send) {
      const preview = frame();
      if (preview?.src.startsWith("https://"))
        preview.contentWindow?.postMessage(
          { type: "s2r:line", line: Number(node?.dataset.line ?? 0) },
          new URL(preview.src).origin,
        );
    }
  };
  useEffect(() => {
    if (!linked) return;
    const receive = (event: MessageEvent) => {
      const preview = frame();
      if (
        !preview?.src ||
        event.source !== preview.contentWindow ||
        event.origin !== new URL(preview.src).origin ||
        event.data?.type !== "s2r:line"
      )
        return;
      const n = event.data.line;
      if (!Number.isSafeInteger(n) || n < 0 || n > 4000) return;
      const row = sourceRef.current?.querySelector<HTMLElement>(
        '[data-line="' + n + '"]',
      );
      if (row || n === 0) mark(row ?? null, false);
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      mark(null, false);
    };
  }, [linked, source]);
  if (!linked) return {};
  return {
    "aria-description":
      "Use arrow keys to inspect JSX elements in the preview. Escape clears the highlight.",
    onPointerMove: (e) =>
      mark((e.target as HTMLElement).closest<HTMLElement>("[data-line]"), true),
    onPointerLeave: () => mark(null, true),
    onBlur: () => mark(null, true),
    onKeyDown: (e) => {
      if (e.key === "Escape") return mark(null, true);
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const rows = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>("[data-tag]"),
      );
      if (!rows.length) return;
      e.preventDefault();
      const index = current.current ? rows.indexOf(current.current) : -1;
      const down = e.key === "ArrowDown";
      const row =
        rows[
          index < 0
            ? down
              ? 0
              : rows.length - 1
            : (index + (down ? 1 : -1) + rows.length) % rows.length
        ];
      mark(row, true);
      row.scrollIntoView?.({ block: "nearest" });
    },
  };
}

function Progress({ stage }: { stage: string }) {
  const current = /checking code|compar|verif|review|adjust/i.test(stage)
    ? 3
    : /generat.*files|repair|writ/i.test(stage)
      ? 2
      : /plan/i.test(stage)
        ? 1
        : 0;
  return (
    <ol className="pipeline" aria-label="Generation progress">
      {["Analyze", "Plan", "Generate", "Verify"].map((name, i) => (
        <li
          key={name}
          aria-current={i === current ? "step" : undefined}
          data-done={i < current}
        >
          {i < current ? "✓ " : ""}
          {name}
        </li>
      ))}
    </ol>
  );
}
export function Workspace() {
  const { projectId } = useParams();
  return <ProjectWorkspace key={projectId} />;
}
function ProjectWorkspace() {
  const { projectId } = useParams(),
    location = useLocation(),
    { config, usage, refresh, notify } = useApp(),
    client = useQueryClient();
  const query = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api<Project>("/projects/" + projectId),
    refetchOnWindowFocus: true,
    refetchInterval: 9 * 60_000,
  });
  const project = query.data;
  const [selected, setSelected] = useState<number | null>(null),
    [view, setView] = useState("split"),
    [liveThumbnails, setLiveThumbnails] = useState(false),
    [screen, setScreen] = useState(window.innerWidth),
    [codeWidth, setCodeWidth] = useState(390),
    [region, setRegion] = useState<Region>(),
    [instruction, setInstruction] = useState<string>(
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
    [referenceIndex, setReferenceIndex] = useState(0),
    [sourcePath, setSourcePath] = useState(""),
    [error, setError] = useState(""),
    [checkDetails, setCheckDetails] = useState(""),
    [typeWarning, setTypeWarning] = useState<{
      versionNo: number;
      text: string;
    }>(),
    [previewFailure, setPreviewFailure] = useState<{
      versionId: string;
      message: string;
    } | null>(null),
    [viewport, setViewport] = useState(() =>
      window.innerWidth < 1680 ? 375 : 768,
    ),
    [dark, setDark] = useState(false),
    [leftWidth, setLeftWidth] = useState(340),
    [dialog, setDialog] = useState<
      "share" | "diff" | "rename" | "feedback" | "version" | "export" | null
    >(null),
    [title, setTitle] = useState(""),
    [compare, setCompare] = useState(0),
    [compareTo, setCompareTo] = useState(0),
    [rating, setRating] = useState(1),
    [comment, setComment] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const resize = () => setScreen(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const desktop = screen >= 1120;
  const tab =
    view === "split" && !desktop ? (streaming ? "code" : "preview") : view;
  const maxLeft = Math.min(520, Math.max(280, screen - (desktop ? 760 : 470)));
  const chatSize = Math.min(maxLeft, leftWidth);
  const maxCode = Math.max(280, screen - chatSize - 480);
  const codeSize = Math.min(maxCode, codeWidth);
  const abort = useRef<AbortController | null>(null),
    pending = useRef<{ body: string; key: string } | null>(null),
    promptRef = useRef<HTMLTextAreaElement>(null),
    deviceRef = useRef<HTMLDivElement>(null),
    filmRef = useRef<HTMLDivElement>(null),
    streamRef = useRef<HTMLPreElement>(null);
  const versions = project?.versions || [],
    version = versions.find((v) => v.version_no === selected) || versions[0];
  const parent = versions.find(
    (v) => v.version_no === version?.base_version_no,
  );
  const left = versions.find((v) => v.version_no === compare);
  const right = versions.find((v) => v.version_no === compareTo);
  const atLimit = !!usage && usage.used >= usage.limit;
  const sources = version?.files;
  const activePath =
    sources && Object.hasOwn(sources, sourcePath) ? sourcePath : "";
  const source = sources?.[activePath] ?? version?.code;
  const linked =
    !activePath &&
    !streaming &&
    tab === "split" &&
    !!source &&
    source.length <= 80000 &&
    source.split("\n", 4001).length <= 4000 &&
    (version?.previewCode === undefined || version.previewCode === source);
  const inspectLine = useLineInspector(streamRef, deviceRef, linked, source);
  const selectVersion = (v: Version) => {
    if (streaming) return;
    setRegion(undefined);
    setSelected(v.version_no);
    setError("");
    setCheckDetails("");
    setOptions(v.options);
    setSourcePath("");
    setPreviewFailure(null);
  };
  useEffect(() => {
    const strip = filmRef.current;
    const frame = strip?.querySelector<HTMLElement>(".selected");
    if (strip && frame)
      strip.scrollLeft =
        frame.offsetLeft - (strip.clientWidth - frame.offsetWidth) / 2;
  }, [version?.id]);
  useEffect(() => {
    if (version) setOptions(version.options);
    setRegion(undefined);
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
  async function start(
    override?: string,
    generationOptions = options,
    tokens?: DesignTokens,
  ) {
    if (abort.current || busy || streaming || atLimit) return;
    const target =
      override === undefined && version && config?.provider === "gemini"
        ? region
        : undefined;
    if (target && !instruction.trim()) {
      setCheckDetails("");
      setError("Describe what to change in the selected area.");
      promptRef.current?.focus();
      return;
    }
    setError("");
    setCheckDetails("");
    setStream("");
    setStage("Starting generation…");
    setSourcePath("");
    setStreaming(true);
    setView((v) => (v === "split" ? v : "code"));
    const controller = new AbortController();
    abort.current = controller;
    let done = false;
    const accept = (versionNo: number) => {
      done = true;
      pending.current = null;
      setSelected(versionNo);
      if (override === undefined) setInstruction("");
      setRegion(undefined);
      setPreviewFailure(null);
      setView((v) => (v === "split" ? v : "preview"));
    };
    try {
      const body = JSON.stringify({
        instruction: override ?? instruction,
        baseVersionNo: version?.version_no,
        options: target
          ? { ...generationOptions, typescript: version.options.typescript }
          : generationOptions,
        region: target,
        tokens,
      });
      if (pending.current?.body !== body)
        pending.current = { body, key: crypto.randomUUID() };
      const response = await fetch(
        "/api/projects/" + projectId + "/generations",
        {
          method: "POST",
          body,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": pending.current.key,
          },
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
          if (event.event === "delta") {
            if (config?.provider === "fake") setStage("Generating React files");
            setStream((s) => s + event.data.text);
          }
          if (event.event === "error") {
            if (typeof event.data.details === "string")
              setCheckDetails(event.data.details);
            throw new Error(event.data.message);
          }
          if (event.event === "done") {
            if (typeof event.data.warnings === "string")
              setTypeWarning({
                versionNo: event.data.versionNo,
                text: event.data.warnings,
              });
            accept(event.data.versionNo);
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
      await reload();
      // The server may have committed just before the connection dropped.
      const key = pending.current?.key;
      const saved =
        key &&
        client
          .getQueryData<Project>(["project", projectId])
          ?.versions?.find((v) => v.idempotency_key === key);
      if (saved) {
        accept(saved.version_no);
        notify("Your version was saved.");
        return;
      }
      if (controller.signal.aborted) {
        pending.current = null;
        notify("Generation stopped.");
      } else setError((e as Error).message);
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
  function restore(versionNo: number) {
    void action(async () => {
      await api("/projects/" + projectId + "/restore", json({ versionNo }));
      setSelected(null);
      setRegion(undefined);
      await reload();
      notify("Restored as a new version.");
    });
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
  const referenceUrl =
    project.imageUrls?.[referenceIndex] ??
    "/api/projects/" +
      project.id +
      "/image" +
      (referenceIndex ? "?index=" + referenceIndex : "");
  const sourcePanel = (
    <div className="code-panel">
      <div className="code-file">
        <Code2 size={14} />
        {sources && !streaming ? (
          <select
            aria-label="Source file"
            value={activePath}
            onChange={(e) => setSourcePath(e.target.value)}
          >
            <option value="">Combined source</option>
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
              ? linked
                ? "Inspect · ↑ ↓"
                : "Read-only source"
              : "Your code will appear here"}
        </span>
      </div>
      <pre
        className="source-code"
        ref={streamRef}
        tabIndex={0}
        role="region"
        aria-label="Component source code"
        {...inspectLine}
      >
        {streaming ? (
          <LineSource text={stream || stage} writing />
        ) : source ? (
          <LineSource text={source} />
        ) : (
          "// Choose Generate to create your first component."
        )}
      </pre>
    </div>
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
            onClick={() => setDialog("export")}
          >
            <Download size={15} /> Export{" "}
            <span className="hide-small">project</span>
          </button>
        </div>
      </div>
      <div
        className="workspace-layout"
        style={{
          gridTemplateColumns: `${chatSize}px 8px ${tab === "split" ? codeSize + "px 8px" : ""} minmax(0,1fr)`,
        }}
      >
        <section className="workspace-left">
          <div className="chat-scroll">
            <References
              project={project}
              index={referenceIndex}
              setIndex={setReferenceIndex}
              version={version}
              live={config?.provider === "gemini"}
              disabled={streaming || busy || atLimit}
              region={region}
              onRegion={setRegion}
              prompt={instruction}
              onPrompt={setInstruction}
              onTokens={(tokens) =>
                void start("Apply the edited design tokens.", options, tokens)
              }
            />
            <div className="version-section">
              <div className="panel-label">
                <Clock size={14} /> Version history{" "}
                <span>{versions.length} saved</span>
                {!!versions.length && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-pressed={liveThumbnails}
                    aria-label={
                      liveThumbnails
                        ? "Hide live thumbnails"
                        : "Show live thumbnails"
                    }
                    title="Live thumbnails in isolated previews"
                    onClick={() => setLiveThumbnails((value) => !value)}
                  >
                    <GalleryHorizontal size={16} />
                  </button>
                )}
              </div>
              {!versions.length ? (
                <div className="versions-empty">
                  <span className="empty-timeline-dot" />
                  <p>Your first generation starts the timeline.</p>
                </div>
              ) : (
                <div className="version-list" ref={filmRef}>
                  {versions.map((v, i) => (
                    <button
                      key={v.id}
                      aria-pressed={version?.id === v.id}
                      title={v.instruction || "Initial generation"}
                      className={
                        "version-item " +
                        (version?.id === v.id ? "selected" : "")
                      }
                      disabled={streaming}
                      onClick={() => selectVersion(v)}
                    >
                      <span
                        className="revision-thumb"
                        aria-hidden="true"
                        title={
                          liveThumbnails
                            ? "Live version preview"
                            : "Reference and version palette"
                        }
                      >
                        <img
                          alt=""
                          loading="lazy"
                          src={
                            project.imageUrls?.[0] ??
                            "/api/projects/" + project.id + "/image"
                          }
                        />
                        {liveThumbnails &&
                          !streaming &&
                          v.previewCode !== null && (
                            <LiveThumbnail version={v} />
                          )}
                        <b>
                          {(
                            v.analysis?.colors ??
                            v.code.match(/#[a-f0-9]{6}\b/gi) ??
                            []
                          )
                            .slice(0, 5)
                            .map((c, j) => (
                              <i key={j} style={{ backgroundColor: c }} />
                            ))}
                        </b>
                      </span>
                      <span>
                        <strong>
                          Version {v.version_no}
                          {v.name && " · " + v.name}
                          {i === 0 && <small>Latest</small>}
                        </strong>
                        <span>{v.instruction || "Initial generation"}</span>
                        <small>
                          {date(v.created_at)} ·{" "}
                          {v.options.typescript ? "TSX" : "JSX"} ·{" "}
                          {v.options.responsive ? "Responsive" : "Fixed layout"}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {version && (
                <div className="frame-caption">
                  <span>
                    {version.name ||
                      version.instruction ||
                      "Initial generation"}
                  </span>
                  <span>
                    {date(version.created_at)} �{" "}
                    {version.options.typescript ? "TSX" : "JSX"}
                  </span>
                </div>
              )}
              {versions.length > 1 && (
                <input
                  className="film-scrub"
                  type="range"
                  aria-label="Scrub versions"
                  min={0}
                  max={versions.length - 1}
                  disabled={streaming}
                  value={versions.indexOf(version)}
                  aria-valuetext={"Version " + version.version_no}
                  onChange={(e) =>
                    selectVersion(versions[e.target.valueAsNumber])
                  }
                />
              )}
              {version && (
                <div className="version-tools">
                  <button
                    className="text-button"
                    disabled={versions.length < 2 || streaming}
                    onClick={() => {
                      setCompare(
                        parent?.version_no ||
                          versions.find((v) => v.id !== version.id)
                            ?.version_no ||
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
                    onClick={() => restore(version.version_no)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                  <button
                    className="text-button"
                    disabled={streaming || busy}
                    onClick={() => {
                      setTitle(version.name ?? "");
                      setDialog("version");
                    }}
                  >
                    <Pencil size={13} />
                    Name version
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="composer">
            {version && (
              <div className="chat-actions">
                <History versions={versions} selected={version} />
                <button
                  className="text-button"
                  disabled={!parent || busy || streaming}
                  title={
                    parent
                      ? "Restore version " +
                        parent.version_no +
                        " as a new version"
                      : "No previous edit"
                  }
                  onClick={() => parent && restore(parent.version_no)}
                >
                  <Undo2 size={14} />
                  Undo
                </button>
              </div>
            )}
            <div className="composer-label">
              <Sparkles size={15} />
              {version ? "Refine in chat" : "Generation instructions"}
            </div>
            <textarea
              ref={promptRef}
              disabled={streaming || busy}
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
            {version && (
              <div className="quick-edits">
                {(config?.provider === "fake"
                  ? ["Dark mode", "Light mode"]
                  : ["Make compact", "Stack on mobile", "Dark mode"]
                ).map((prompt) => (
                  <button
                    key={prompt}
                    disabled={
                      streaming ||
                      busy ||
                      instruction.length + prompt.length + 1 > 1000
                    }
                    onClick={() => {
                      setInstruction((current) =>
                        [current.trim(), prompt].filter(Boolean).join("\n"),
                      );
                      promptRef.current?.focus();
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            <div className="composer-options">
              <select
                aria-label="Output format"
                value={
                  (region ? version.options : options).typescript
                    ? "tsx"
                    : "jsx"
                }
                disabled={streaming || !!region}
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
            {config?.provider === "gemini" && config.highFidelity !== false && (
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
            {error && checkDetails ? (
              <details className="check-details">
                <summary>Preview check details</summary>
                <pre tabIndex={0}>{checkDetails}</pre>
              </details>
            ) : !streaming &&
              !error &&
              typeWarning &&
              typeWarning.versionNo === version?.version_no ? (
              <details className="check-details">
                <summary>TypeScript warnings</summary>
                <pre tabIndex={0}>{typeWarning.text}</pre>
              </details>
            ) : null}
            {atLimit && (
              <div className="error-message">
                Daily limit reached. Resets{" "}
                {new Date(usage!.resetsAt).toLocaleString()}.
              </div>
            )}
            <div className="composer-bottom">
              <span>
                {config?.provider === "fake" && config.hasApiKey
                  ? "Preset"
                  : "Generations"}{" "}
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
                  disabled={atLimit || busy}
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
          </div>
        </section>
        <Divider
          label="Resize chat"
          width={chatSize}
          min={280}
          max={maxLeft}
          resize={setLeftWidth}
        />
        {tab === "split" && (
          <>
            {sourcePanel}
            <Divider
              label="Resize code"
              width={codeSize}
              min={280}
              max={maxCode}
              resize={setCodeWidth}
            />
          </>
        )}
        <section className="workspace-right">
          <div className="preview-toolbar">
            <div className="preview-tabs">
              {desktop && (
                <button
                  aria-pressed={tab === "split"}
                  className={tab === "split" ? "active" : ""}
                  onClick={() => setView("split")}
                >
                  <Columns2 size={14} />
                  Split
                </button>
              )}
              <button
                aria-pressed={tab === "preview"}
                className={tab === "preview" ? "active" : ""}
                onClick={() => setView("preview")}
              >
                <Monitor size={14} /> Preview
              </button>
              <button
                aria-pressed={tab === "code"}
                className={tab === "code" ? "active" : ""}
                onClick={() => setView("code")}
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
              {tab !== "preview" && (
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
          {streaming && (
            <>
              <Progress stage={stage} />
              <Scanner stage={stage} src={referenceUrl} />
            </>
          )}
          {tab === "code" ? (
            sourcePanel
          ) : streaming ? null : version ? (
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
                  ref={deviceRef}
                  className="preview-device"
                  style={{ width: viewport, flexShrink: 0 }}
                >
                  <PreviewPane
                    inspect={linked ? "split" : "preview"}
                    key={version.id}
                    code={
                      version.previewCode === undefined
                        ? version.code
                        : version.previewCode
                    }
                    typescript={version.options.typescript}
                    onError={handlePreviewError}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="preview-blank">
              <div className="proof-copy register" aria-hidden="true">
                <img src={referenceUrl} alt="" />
                <svg
                  viewBox="0 0 200 140"
                  preserveAspectRatio="none"
                  fill="none"
                  stroke="currentColor"
                >
                  <path
                    d="M100 0H200V140H100Z"
                    fill="var(--panel)"
                    stroke="none"
                  />
                  <path d="M100 8H192V25H100M100 35H149V92H100M158 35H192V92H158ZM100 102H192V132H100" />
                  <path d="M100 0V140" strokeWidth="2" stroke="var(--signal)" />
                </svg>
              </div>
              <h2>Ready to generate</h2>
              <p>Choose Generate to turn this screenshot into React.</p>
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
      {dialog === "export" && version && (
        <Suspense fallback={<Loading />}>
          <ExportDialog
            version={version}
            title={project.title}
            onClose={() => setDialog(null)}
          />
        </Suspense>
      )}
      {dialog === "version" && version && (
        <Modal
          title={"Name version " + version.version_no}
          onClose={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || !title.trim()) return;
              void action(async () => {
                await api(
                  "/projects/" +
                    project.id +
                    "/generations/" +
                    version.version_no,
                  json({ name: title.trim() }, "PATCH"),
                );
                await reload();
                setDialog(null);
                notify("Version name saved.");
              });
            }}
          >
            <label>
              Version name
              <input
                required
                name="versionName"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button
                className="button"
                type="button"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <button
                className="button primary"
                disabled={busy || !title.trim()}
              >
                Save name
              </button>
            </div>
          </form>
        </Modal>
      )}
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
                    {v.name && " · " + v.name}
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
                    {v.name && " · " + v.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {left && right && <Comparison left={left} right={right} />}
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
