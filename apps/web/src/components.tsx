import { useEffect, useRef, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Layers,
  Moon,
  Sun,
  Search,
  ArrowUpRight,
  Settings,
  LogOut,
  Code2,
  Leaf,
  ArrowRight,
  X,
} from "lucide-react";
import { useApp } from "./context";
import { api, json } from "./lib";
import { UsageMeter } from "./UsageMeter";
import "./project-intake.css";
import { animate } from "framer-motion/dom/mini";
function enter(node: HTMLElement | null) {
  if (
    node?.animate &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    animate(
      node,
      { opacity: [0.35, 1], transform: ["translateY(6px)", "translateY(0px)"] },
      { duration: 0.18 },
    );
}
export function Mark() {
  return (
    <svg
      className="press-mark"
      viewBox="0 0 40 36"
      width="40"
      height="36"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M0 0H18V8H8V18H0ZM40 36H22V28H32V18H40ZM22 0H40V8H30L18 36H0V28H10Z"
      />
    </svg>
  );
}
export function Shell({
  children,
  title = "Overview",
  wide = false,
  onFiles,
}: {
  children: ReactNode;
  title?: string;
  wide?: boolean;
  onFiles?: (files: File[]) => void;
}) {
  const { user, usage, config, notify, pendingDrop, endSession } = useApp();
  const nav = useNavigate();
  const [palette, setPalette] = useState(false);
  const [term, setTerm] = useState("");
  const [night, setNight] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  const page = useRef<HTMLElement>(null);
  useEffect(() => enter(page.current), [title]);
  useEffect(() => {
    const root = page.current;
    if (!root) return;
    const media = window.matchMedia?.(
      "(pointer:fine) and (prefers-reduced-motion:no-preference)",
    );
    function follow(event: PointerEvent) {
      if (!media?.matches) return;
      const target = (event.target as Element).closest<HTMLElement>(
        ".bed,.magnet",
      );
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty("--mx", event.clientX - rect.left + "px");
      target.style.setProperty("--my", event.clientY - rect.top + "px");
      if (target.matches(".magnet"))
        target.style.translate =
          (event.clientX - rect.left - rect.width / 2) * 0.09 +
          "px " +
          (event.clientY - rect.top - rect.height / 2) * 0.12 +
          "px";
    }
    function reset(event: PointerEvent) {
      const target = (event.target as Element).closest<HTMLElement>(".magnet");
      if (target) target.style.translate = "";
    }
    root.addEventListener("pointermove", follow);
    root.addEventListener("pointerout", reset);
    return () => {
      root.removeEventListener("pointermove", follow);
      root.removeEventListener("pointerout", reset);
    };
  }, [title]);
  function theme() {
    const next = night ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setNight(!night);
    try {
      localStorage.setItem("s2r-theme", next);
    } catch {
      /* Storage is optional. */
    }
  }
  const commands = [
    ["New project", "/app/new"],
    ["My library", "/app"],
    ["Settings", "/settings"],
    [night ? "Use light theme" : "Use dark theme", ""],
  ].filter(([name]) => {
    let position = 0;
    for (const letter of term.trim().toLowerCase()) {
      const index = name.toLowerCase().indexOf(letter, position);
      if (index < 0) return false;
      position = index + 1;
    }
    return true;
  });
  function run(path: string) {
    setPalette(false);
    if (path) nav(path);
    else theme();
  }
  function open() {
    setTerm("");
    setPalette(true);
  }
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!user) return;
    const inDialog = () => document.querySelector("dialog[open]");
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "k" ||
        inDialog()
      )
        return;
      event.preventDefault();
      if (!event.repeat) open();
    }
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      if (!inDialog()) setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!files.length || event.defaultPrevented) return;
      event.preventDefault();
      if (inDialog()) return;
      if (onFiles) onFiles(files);
      else {
        pendingDrop.current = { owner: user.id, files };
        nav("/app/new");
      }
    };
    window.addEventListener("keydown", shortcut);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [user, nav, pendingDrop, onFiles]);
  return (
    <div className="app-shell">
      {dragging && (
        <div role="status" className="screenshot-target">
          {onFiles ? "Drop to add screenshots" : "Drop to start a new project"}
        </div>
      )}
      <header className="rail">
        <Link to="/" className="wordmark">
          <Mark />
          Shot2React
        </Link>
        <nav aria-label="Main">
          {user ? (
            <Link to="/app">
              <Layers size={16} />
              My library
            </Link>
          ) : (
            <a href="/#how-it-works">How it works</a>
          )}
          {!user && <a href="/#faq">FAQ</a>}
          <a
            className="learn"
            href="https://react.dev/learn"
            target="_blank"
            rel="noreferrer"
          >
            React docs <ArrowUpRight size={14} />
          </a>
        </nav>
        <div className="rail-end">
          {user && (
            <>
              <UsageMeter usage={usage} dailyLimit={config?.dailyLimit} />
              <button
                className="commands"
                onClick={open}
                aria-label="Command palette"
                aria-keyshortcuts="Meta+K Control+K"
              >
                <Search size={16} />
                <kbd>
                  {/Mac|iPhone|iPad/.test(navigator.platform)
                    ? "⌘ K"
                    : "Ctrl K"}
                </kbd>
              </button>
            </>
          )}
          <button
            className="icon-button"
            aria-label={night ? "Use light theme" : "Use dark theme"}
            onClick={theme}
          >
            {night ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {user ? (
            <>
              <Link
                to="/settings"
                className="icon-button"
                aria-label="Settings"
                title={user.name}
              >
                <Settings size={18} />
              </Link>
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={async () => {
                  try {
                    await api("/auth/logout", json({}));
                    endSession();
                    location.replace("/");
                  } catch (e) {
                    notify((e as Error).message);
                  }
                }}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <Link to="/login">Sign in</Link>
          )}
          <Link
            to="/app/new"
            className="button primary"
            aria-label={user ? "New project" : "Get started"}
          >
            {user ? <Plus size={16} /> : null}
            <span>{user ? "New project" : "Get started"}</span>
            {!user && <ArrowRight size={16} />}
          </Link>
        </div>
      </header>
      {config?.provider === "fake" && !config.hasApiKey && (
        <div className="provider-note">
          Demo generator active. Add a Gemini key on the server to convert your
          own images.
        </div>
      )}
      {palette && (
        <Modal title="Commands" onClose={() => setPalette(false)}>
          <div
            className="palette"
            onKeyDown={(event) => {
              if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
              const elements = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  "input,button",
                ),
              );
              event.preventDefault();
              elements[
                (elements.indexOf(event.target as HTMLElement) +
                  (event.key === "ArrowDown" ? 1 : -1) +
                  elements.length) %
                  elements.length
              ].focus();
            }}
          >
            <input
              aria-label="Search commands"
              placeholder="Search commands…"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && commands[0]) run(commands[0][1]);
              }}
            />
            {commands.map(([label, path]) => (
              <button key={term + label} onClick={() => run(path)}>
                {label}
                <ArrowRight size={15} />
              </button>
            ))}
            {!commands.length && <p>No matching commands</p>}
          </div>
        </Modal>
      )}
      <main ref={page} className={wide ? "page page-wide" : "page"}>
        {children}
      </main>
    </div>
  );
}
export function StudioSample({ compact = false }: { compact?: boolean }) {
  return (
    <div className={"studio-sample " + (compact ? "compact" : "")}>
      <div className="sample-nav">
        <strong>
          <Leaf size={14} /> form & field
        </strong>
        <span>
          Our work　 The studio　 <b>Let's talk ↗</b>
        </span>
      </div>
      <div className="sample-content">
        <div className="sample-eyebrow">
          INDEPENDENT DESIGN STUDIO · EST. 2024
        </div>
        <h3>
          Good things
          <br />
          grow from <em>great design.</em>
        </h3>
        <p>
          We turn thoughtful ideas into brands and digital
          <br />
          experiences that feel a little more human.
        </p>
        <span className="sample-cta">
          Explore our work <ArrowRight size={11} />
        </span>
        <div className="sample-tiles">
          <div>
            <small>BRAND STRATEGY · IDENTITY</small>
            <b>
              bloom<sup>®</sup>
            </b>
            <ArrowUpRight size={15} />
          </div>
          <div>
            <small>DIGITAL EXPERIENCE</small>
            <b>slow living.</b>
            <ArrowUpRight size={15} />
          </div>
        </div>
      </div>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current,
      trigger = document.activeElement as HTMLElement | null;
    dialog?.showModal?.();
    enter(dialog);
    dialog?.querySelector<HTMLInputElement>(".palette input")?.focus();
    return () => {
      dialog?.close?.();
      trigger?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button
          onClick={onClose}
          className="icon-button"
          aria-label="Close dialog"
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Empty({
  icon = <Code2 />,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function ErrorMessage({ error }: { error?: string | null }) {
  return error ? (
    <div role="alert" className="error-message">
      {error}
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="loading-state" role="status">
      <div className="ghost" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <span className="spinner" /> Getting your workspace ready…
    </div>
  );
}
