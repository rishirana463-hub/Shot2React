import { useEffect, useRef, useId, useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Plus,
  Layers,
  LayoutGrid,
  ArrowUpRight,
  Zap,
  Settings,
  LogOut,
  ChevronRight,
  Code2,
  Leaf,
  ArrowRight,
  X,
  BookOpen,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useApp } from "./context";
import { api, json } from "./lib";
import { UsageMeter } from "./UsageMeter";
import "./project-intake.css";
export function Mark() {
  return (
    <span className="brand-mark">
      <Zap size={21} fill="currentColor" />
    </span>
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
  const { user, usage, config, notify, pendingDrop } = useApp();
  const nav = useNavigate(),
    client = useQueryClient();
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
      if (!onFiles && !event.repeat) nav("/app/new");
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
      <aside className="sidebar">
        <Link to="/" className="brand">
          <Mark />
          <span>
            shot<span className="brand-two">2</span>react
            <span className="brand-dot">.</span>
          </span>
        </Link>
        <div className="workspace-label">YOUR CREATIVE SPACE</div>
        <NavLink
          className="new-project-link"
          to="/app/new"
          aria-keyshortcuts={user ? "Meta+K Control+K" : undefined}
        >
          <Plus size={17} /> New project{" "}
          {user && (
            <span aria-hidden="true">
              {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}
            </span>
          )}
        </NavLink>
        <nav className="main-nav">
          <NavLink to="/" end>
            <LayoutGrid size={18} /> Overview
          </NavLink>
          <NavLink to="/app" end>
            <Layers size={18} /> My library <span className="nav-badge">↗</span>
          </NavLink>
          <a href="/#how-it-works">
            <BookOpen size={18} /> How it works <ArrowUpRight size={13} />
          </a>
        </nav>
        <div className="sidebar-note">
          <span className="little-spark">✳</span>
          <p>
            A little inspiration.
            <br />A lot of possibility.
          </p>
          <span>Your next idea starts here.</span>
        </div>
        <div className="sidebar-bottom">
          <UsageMeter
            usage={usage}
            sample={config?.provider === "fake"}
            dailyLimit={config?.dailyLimit}
          />
          {user ? (
            <div className="profile">
              <span className="avatar">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <Link to="/settings">
                <strong>{user.name}</strong>
                <small>Personal workspace</small>
              </Link>
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={async () => {
                  try {
                    await api("/auth/logout", json({}));
                    client.clear();
                    nav("/");
                    location.reload();
                  } catch (e) {
                    notify((e as Error).message);
                  }
                }}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <Link className="sidebar-signin" to="/login">
              Sign in to your workspace <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <span>{title}</span>
          </div>
          <div className="top-actions">
            <span className="system-status">
              <i /> All systems creative
            </span>
            <a
              href="https://react.dev/learn"
              target="_blank"
              rel="noreferrer"
              className="docs-link"
            >
              React docs <ArrowUpRight size={13} />
            </a>
            {user ? (
              <Link
                to="/settings"
                className="icon-button"
                aria-label="Settings"
              >
                <Settings size={18} />
              </Link>
            ) : (
              <Link to="/login" className="small-button">
                Sign in <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </header>
        <main className={wide ? "page page-wide" : "page"}>{children}</main>
      </div>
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
    dialog?.showModal();
    return () => {
      dialog?.close();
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
    <div className="loading-state">
      <span className="spinner" /> Getting your workspace ready…
    </div>
  );
}
