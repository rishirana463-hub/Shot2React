import { useRef, useState, type PointerEvent } from "react";
import { Crop, ExternalLink, ImagePlus, Palette, X } from "lucide-react";
import { diffLines } from "diff";
import type {
  DesignTokens,
  Project,
  Region,
  Version,
} from "@shot2react/shared";
import { Modal } from "./components";
import { PreviewPane } from "./PreviewPane";

type Bounds = Omit<Region, "index">;
const percent = (value: number) => Math.round(value * 100);
function RegionDialog({
  src,
  initial,
  prompt,
  onClose,
  onApply,
}: {
  src: string;
  initial?: Region;
  prompt: string;
  onClose: () => void;
  onApply: (bounds: Bounds, prompt: string) => void;
}) {
  const [draft, setDraft] = useState(prompt);
  const [box, setBox] = useState<Bounds>(
    initial
      ? {
          x: percent(initial.x),
          y: percent(initial.y),
          width: percent(initial.width),
          height: percent(initial.height),
        }
      : { x: 25, y: 25, width: 50, height: 50 },
  );
  const anchor = useRef<{ x: number; y: number; id: number } | null>(null);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.max(0, Math.min(100, percent(n)));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = anchor.current;
    if (!start || start.id !== event.pointerId) return;
    const end = point(event);
    setBox({
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    });
  };
  const { x, y, width, height } = box;
  const valid =
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= 100 &&
    y + height <= 100;
  return (
    <Modal title="Select region" onClose={onClose}>
      <p>
        Draw a box, drag its corners or enter percentages. Choose Use region to
        continue in chat.
      </p>
      <div
        className="region-surface"
        onPointerDown={(e) => {
          if (e.button !== 0 || anchor.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const handle = (e.target as HTMLElement).dataset.handle;
          anchor.current = handle
            ? {
                x: handle.includes("w") ? x + width : x,
                y: handle.includes("n") ? y + height : y,
                id: e.pointerId,
              }
            : { ...point(e), id: e.pointerId };
        }}
        onPointerMove={move}
        onPointerUp={(e) => {
          move(e);
          anchor.current = null;
        }}
        onLostPointerCapture={() => {
          anchor.current = null;
        }}
      >
        <img
          src={src}
          alt="Screenshot for region selection"
          draggable={false}
        />
        {valid && (
          <span
            style={{
              left: x + "%",
              top: y + "%",
              width: width + "%",
              height: height + "%",
            }}
          >
            <svg
              aria-hidden="true"
              className="marquee-edge"
              width="100%"
              height="100%"
            >
              <rect
                width="100%"
                height="100%"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeDasharray="6 5"
              />
            </svg>
            {["nw", "ne", "se", "sw"].map((dir) => (
              <i key={dir} data-handle={dir} aria-hidden="true" />
            ))}
          </span>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid)
            onApply(
              {
                x: x / 100,
                y: y / 100,
                width: width / 100,
                height: height / 100,
              },
              draft,
            );
        }}
      >
        <label className="region-prompt">
          Region prompt
          <input
            placeholder="Describe the change in this area…"
            maxLength={1000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <div className="region-values">
          {(["x", "y", "width", "height"] as const).map((key, i) => (
            <label key={key}>
              {["Left", "Top", "Width", "Height"][i]} (%)
              <input
                name={key}
                type="number"
                required
                min={i < 2 ? 0 : 1}
                max={100}
                value={Number.isFinite(box[key]) ? box[key] : ""}
                onChange={(e) =>
                  setBox({ ...box, [key]: e.target.valueAsNumber })
                }
              />
            </label>
          ))}
        </div>
        {!valid && (
          <p role="alert">Choose a nonempty area inside the screenshot.</p>
        )}
        <div className="modal-actions">
          <button className="button" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!valid}>
            Use region
          </button>
        </div>
      </form>
    </Modal>
  );
}

const hex = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function TokenDialog({
  analysis,
  onClose,
  onApply,
}: {
  analysis: DesignTokens;
  onClose: () => void;
  onApply: (tokens: DesignTokens) => void;
}) {
  // Only send editable fields, never the full vision analysis.
  const [tokens, setTokens] = useState({
    colors: analysis.colors,
    fonts: analysis.fonts,
  });
  const [activeColor, setActiveColor] = useState<number | null>(null);
  const changed = (["colors", "fonts"] as const).some((key) =>
    tokens[key].some((value, i) => value.trim() !== analysis[key][i]),
  );
  const valid =
    tokens.colors.every((c) => hex.test(c.trim())) &&
    tokens.fonts.every((f) => f.trim() && f.trim().length <= 80);
  return (
    <Modal title="Design tokens" onClose={onClose}>
      <p>
        Change the extracted colors and fonts. Regenerating applies them across
        this version and uses one generation.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && changed)
            onApply({
              colors: tokens.colors.map((c) => c.trim()),
              fonts: tokens.fonts.map((f) => f.trim()),
            });
        }}
      >
        <div
          className="token-sample"
          aria-label="Token preview"
          role="group"
          style={{ fontFamily: tokens.fonts[0] }}
        >
          Aa · Heading
          <div>
            {tokens.colors.map((color, i) => (
              <i
                key={i}
                data-active={activeColor === i}
                style={{
                  backgroundColor: hex.test(color) ? color : "transparent",
                }}
              />
            ))}
          </div>
        </div>
        <datalist id="fonts">
          {[
            "DM Sans",
            "Arial",
            "Georgia",
            "Verdana",
            "Courier New",
            "system-ui",
            "serif",
            "monospace",
          ].map((font) => (
            <option key={font}>{font}</option>
          ))}
        </datalist>
        <div className="token-fields">
          {(["colors", "fonts"] as const).map((key) =>
            tokens[key].map((value, i) => {
              const color = key === "colors";
              const label = (color ? "Color " : "Font ") + (i + 1);
              const update = (v: string) =>
                setTokens({
                  ...tokens,
                  [key]: tokens[key].map((prev, j) => (i === j ? v : prev)),
                });
              return (
                <div
                  key={label}
                  onFocus={() => setActiveColor(color ? i : null)}
                  onBlur={() => setActiveColor(null)}
                >
                  <label>
                    {label}
                    <input
                      name={label}
                      list={color ? undefined : "fonts"}
                      style={color ? undefined : { fontFamily: value }}
                      value={value}
                      spellCheck={false}
                      required
                      maxLength={color ? 9 : 80}
                      onChange={(e) => update(e.target.value)}
                    />
                  </label>
                  {color && /^#[0-9a-f]{6}$/i.test(value) && (
                    <input
                      type="color"
                      aria-label={"Pick color " + (i + 1)}
                      value={value}
                      onChange={(e) => update(e.target.value)}
                    />
                  )}
                </div>
              );
            }),
          )}
        </div>
        {!valid && (
          <p role="alert">
            Use hex colors such as #255d49 and font names up to 80 characters.
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!valid || !changed}>
            Regenerate
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function References({
  index,
  setIndex,
  project,
  version,
  live,
  disabled,
  region,
  onRegion,
  prompt = "",
  onPrompt,
  onTokens,
}: {
  index: number;
  setIndex: (index: number) => void;
  project: Project;
  version?: Version;
  live: boolean;
  disabled: boolean;
  region?: Region;
  prompt?: string;
  onPrompt?: (value: string) => void;
  onRegion: (region?: Region) => void;
  onTokens: (tokens: DesignTokens) => void;
}) {
  const [editor, setEditor] = useState<"region" | "tokens" | null>(null);
  const images = [
    { width: project.image_width, height: project.image_height },
    ...(project.references ?? []),
  ];
  const image = images[index] ?? images[0];
  const src =
    project.imageUrls?.[index] ??
    "/api/projects/" + project.id + "/image" + (index ? "?index=" + index : "");
  const analysis = version?.analysis;
  const hasTokens = !!(analysis?.colors.length || analysis?.fonts.length);
  return (
    <div className="reference-section">
      <div className="panel-label">
        <ImagePlus size={14} /> Reference
        {images.length > 1 ? (
          <select
            aria-label="Reference screenshot"
            value={index}
            disabled={disabled}
            onChange={(e) => {
              setIndex(Number(e.target.value));
              onRegion(undefined);
            }}
          >
            {images.map((_, i) => (
              <option value={i} key={i}>
                Screenshot {i + 1}
              </option>
            ))}
          </select>
        ) : (
          <span>Screenshot</span>
        )}
      </div>
      <a
        className="reference-image"
        href={src}
        target="_blank"
        rel="noreferrer"
      >
        <img
          src={src}
          alt={
            index
              ? "Reference screenshot " + (index + 1)
              : "Original reference screenshot"
          }
          width={image.width}
          height={image.height}
        />
        <span>
          <ExternalLink size={13} /> View original
        </span>
      </a>
      <p className="reference-size">
        {image.width} × {image.height}
        <span>Private · Only you</span>
      </p>
      {version && (
        <>
          <div className="reference-tools">
            <button
              className="text-button"
              disabled={!live || disabled}
              onClick={() => setEditor("region")}
            >
              <Crop size={14} />
              {region ? "Edit region" : "Select region"}
            </button>
            <button
              className="text-button"
              disabled={!live || disabled || !hasTokens || !!region}
              onClick={() => setEditor("tokens")}
            >
              <Palette size={14} />
              Design tokens
            </button>
          </div>
          {region ? (
            <div className="region-status" role="status">
              Area {percent(region.width)}% × {percent(region.height)}% on
              screenshot {index + 1}
              <button
                className="icon-button"
                aria-label="Clear region"
                disabled={disabled}
                onClick={() => onRegion(undefined)}
              >
                <X size={14} />
              </button>
            </div>
          ) : !live ? (
            <p className="tool-note">Region and token edits require Gemini.</p>
          ) : !hasTokens ? (
            <p className="tool-note">
              No design tokens were extracted for this version.
            </p>
          ) : null}
          {editor === "region" && (
            <RegionDialog
              src={src}
              initial={region}
              prompt={prompt}
              onClose={() => setEditor(null)}
              onApply={(bounds, draft) => {
                onPrompt?.(draft);
                onRegion({ ...bounds, index });
                setEditor(null);
              }}
            />
          )}
          {editor === "tokens" && analysis && (
            <TokenDialog
              analysis={analysis}
              onClose={() => setEditor(null)}
              onApply={(tokens) => {
                onTokens(tokens);
                setEditor(null);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

export function History({
  versions,
  selected,
}: {
  versions: Version[];
  selected: Version;
}) {
  const byNumber = new Map(versions.map((v) => [v.version_no, v]));
  const path: Version[] = [];
  let current: Version | undefined = selected;
  while (current) {
    path.push(current);
    byNumber.delete(current.version_no);
    current = byNumber.get(current.base_version_no ?? 0);
  }
  return (
    <details className="chat-history">
      <summary>Chat history</summary>
      <ol aria-label="Edit history">
        {path.reverse().map((v) => (
          <li key={v.id}>
            <p>{v.instruction || "Recreate the screenshot"}</p>
            <span>
              Version {v.version_no}
              {v.name ? " · " + v.name : ""}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function pairedChanges(left: string, right: string) {
  const groups: { left: string; right: string; changed: boolean }[] = [];
  for (const part of diffLines(left, right)) {
    const changed = !!(part.added || part.removed);
    if (part.added && groups.at(-1)?.changed && !groups.at(-1)?.right)
      groups.at(-1)!.right = part.value;
    else
      groups.push({
        left: part.added ? "" : part.value,
        right: part.removed ? "" : part.value,
        changed,
      });
  }
  return groups;
}

export function Comparison({ left, right }: { left: Version; right: Version }) {
  const [preview, setPreview] = useState(false);
  const [file, setFile] = useState("");
  const paths = Array.from(
    new Set([
      ...Object.keys(left.files ?? {}),
      ...Object.keys(right.files ?? {}),
    ]),
  );
  const active = paths.includes(file) ? file : "";
  const source = (v: Version) => (active ? (v.files?.[active] ?? "") : v.code);
  return (
    <>
      <div className="comparison-controls">
        <div className="preview-tabs">
          <button
            aria-pressed={!preview}
            className={preview ? "" : "active"}
            onClick={() => setPreview(false)}
          >
            Code
          </button>
          <button
            aria-pressed={preview}
            className={preview ? "active" : ""}
            onClick={() => setPreview(true)}
          >
            Preview
          </button>
        </div>
        {!preview && paths.length > 0 && (
          <select
            aria-label="Compare file"
            value={active}
            onChange={(e) => setFile(e.target.value)}
          >
            <option value="">Combined source</option>
            {paths.map((path) => (
              <option key={path}>{path}</option>
            ))}
          </select>
        )}
      </div>
      <div
        key={[left.id, right.id, active, preview].join("-")}
        className="comparison-scroll"
        tabIndex={0}
        role="region"
        aria-label={preview ? "Version previews" : "Version differences"}
      >
        {preview ? (
          <div className="paired-previews">
            {[left, right].map((v, i) => (
              <div
                key={i + "-" + v.id}
                role="group"
                aria-label={"Version " + v.version_no}
              >
                <PreviewPane
                  code={v.previewCode === undefined ? v.code : v.previewCode}
                  typescript={v.options.typescript}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="diff-code paired-code">
            <div className="diff-labels">
              <strong>Version {left.version_no}</strong>
              <strong>Version {right.version_no}</strong>
            </div>
            {source(left) === source(right) ? (
              <p>No changes in this source.</p>
            ) : (
              pairedChanges(source(left), source(right)).map((part, i) => (
                <div key={i}>
                  <pre
                    className={part.changed && part.left ? "diff-removed" : ""}
                  >
                    {part.changed && part.left ? "− " : "  "}
                    {part.left}
                  </pre>
                  <pre
                    className={part.changed && part.right ? "diff-added" : ""}
                  >
                    {part.changed && part.right ? "+ " : "  "}
                    {part.right}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </>
  );
}
