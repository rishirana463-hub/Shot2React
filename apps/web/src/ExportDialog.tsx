import { useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import type { Version } from "@shot2react/shared";
import { Modal, ErrorMessage } from "./components";
import { useApp } from "./context";
import { buildProjectFiles, type Framework } from "./export-files";
import "./export-dialog.css";

function celebrateExport(userId?: string) {
  const key = "s2r-exported-" + userId;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {
    return;
  }
  if (
    window.matchMedia?.("(prefers-reduced-motion:reduce)").matches ||
    !document.body.animate
  )
    return;
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("i");
    piece.className = "paper-bit";
    piece.setAttribute("aria-hidden", "true");
    document.body.append(piece);
    const offset = Math.sin(i * 3.8) * Math.min(innerWidth * 0.46, 440);
    piece.animate(
      [
        { transform: "translate(0,0)" },
        {
          transform: `translate(${offset * 0.64}px,-${80 + (i % 6) * 32}px) rotate(160deg)`,
          offset: 0.4,
        },
        { transform: `translate(${offset}px,45vh) rotate(440deg)`, opacity: 0 },
      ],
      { duration: 950 + (i % 7) * 65, easing: "ease-out" },
    ).onfinish = () => piece.remove();
  }
}
export default function ExportDialog({
  version,
  title,
  onClose,
}: {
  version: Version;
  title: string;
  onClose: () => void;
}) {
  const [framework, setFramework] = useState<Framework>("vite");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const app = useApp();

  async function download() {
    setBusy(true);
    setError("");
    try {
      const { exportProject } = await import("./export-zip");
      await exportProject(version, title, framework);
      app.notify("ZIP ready. Take it for a spin.");
      celebrateExport(app.user?.id);
      onClose();
    } catch {
      setError("Couldn’t create the ZIP. Try downloading again.");
    } finally {
      setBusy(false);
    }
  }

  let files;
  try {
    files = buildProjectFiles(version, title, framework);
  } catch {
    return (
      <Modal title="Export project" onClose={onClose}>
        <ErrorMessage error="This version has invalid files. Choose another version or regenerate it." />
      </Modal>
    );
  }
  const language = version.options.typescript ? "TSX" : "JSX";
  return (
    <Modal title="Export project" onClose={onClose}>
      <div className="export-options">
        <p>
          Version {version.version_no} · React {language} + Tailwind
        </p>
        <fieldset disabled={busy}>
          <legend>Framework</legend>
          <div>
            {(["vite", "next"] as const).map((key) => (
              <label key={key}>
                <input
                  type="radio"
                  name="framework"
                  checked={framework === key}
                  onChange={() => setFramework(key)}
                />
                {key === "next" ? "Next.js" : "Vite"}
              </label>
            ))}
          </div>
        </fieldset>
        <p>
          Includes source files, setup instructions, ESLint and{" "}
          <code>.env.example</code>.
        </p>
        <ErrorMessage error={error} />
        <button
          className="button primary"
          type="button"
          onClick={download}
          disabled={busy}
        >
          <Download size={16} aria-hidden="true" />
          {busy ? "Preparing ZIP…" : "Download ZIP"}
        </button>
        <form
          method="post"
          action="https://stackblitz.com/run"
          target="_blank"
          rel="noopener noreferrer"
        >
          <input type="hidden" name="project[title]" value={title} />
          <input
            type="hidden"
            name="project[description]"
            value="Exported from Shot2React"
          />
          <input type="hidden" name="project[template]" value="node" />
          {Object.entries(files).map(([path, source]) => (
            <input
              key={path}
              type="hidden"
              name={`project[files][${path}]`}
              value={source}
            />
          ))}
          <button
            className="button"
            type="submit"
            disabled={busy}
            aria-describedby="stackblitz-notice"
          >
            Open in StackBlitz <ExternalLink size={14} aria-hidden="true" />
          </button>
          <p id="stackblitz-notice">
            Opening a new tab sends the project title and starter files to
            StackBlitz. Screenshots and chat stay private.
          </p>
        </form>
      </div>
    </Modal>
  );
}
