import {
  useState,
  useEffect,
  useRef,
  type PointerEvent,
  type CSSProperties,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Play,
  Pause,
  ScanLine,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { Shell } from "./components";
import { showcaseOnly, repository } from "./showcase";

const steps = ["Screenshot", "Analysis", "Components", "Live app"];
const sampleCode = `import { useState } from 'react'

export default function Stereo() {
  const [on, play] = useState(false)

  return (
    <main>
      <Masthead />
      <Sleeve title="Phase Shift" />
      <button onClick={() => play(!on)}>
        {on ? 'Pause' : 'Play'}
      </button>
    </main>
  )
}`;
const reduce = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function Sleeve() {
  return (
    <div className="sleeve" aria-hidden="true">
      <div className="vinyl">
        <i />
      </div>
      <div className="print">
        <b>Phase Shift</b>
        <small>MONO / 33⅓</small>
        <svg viewBox="0 0 320 320">
          {Array.from({ length: 49 }, (_, i) => (
            <ellipse
              key={i}
              cx="160"
              cy="160"
              rx={141 - i * 1.8}
              ry={52 - i * 0.56}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.1"
              transform={`rotate(${i * 3.8 - 32} 160 160)`}
            />
          ))}
        </svg>
        <span>KAITO &nbsp; / &nbsp; LP 01</span>
        <i />
      </div>
    </div>
  );
}
function RecordShop({ live = false }: { live?: boolean }) {
  const [on, toggle] = useState(false);
  const playing = live && on;
  return (
    <div className="record-shop" data-spin={playing}>
      <div className="shop-top">
        <strong>◒ Stereo Dept.</strong>
        <span>Releases　　 Artists</span>
        <span>Bag (0)</span>
      </div>
      <Sleeve />
      <div className="deck">
        {live ? (
          <button
            aria-label={playing ? "Pause record" : "Play record"}
            onClick={() => toggle(!on)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
        ) : (
          <i>
            <Play />
          </i>
        )}
        <div>
          <b>Phase Shift</b>
          <small>Kaito</small>
        </div>
        <div className="waveform">
          {Array.from({ length: 48 }, (_, i) => (
            <i
              key={i}
              style={{
                height:
                  20 +
                  Math.abs(Math.sin(i * 17) * Math.cos(i * 0.21)) * 80 +
                  "%",
                animationDelay: -i * 0.085 + "s",
              }}
            />
          ))}
        </div>
        <small>03:42</small>
      </div>
    </div>
  );
}
function Scan({ phase }: { phase: number }) {
  return (
    <div className="scan-pane" data-phase={phase}>
      <RecordShop key={phase} live={phase === 3} />
      {phase === 1 && (
        <>
          <div className="sweep" />
          {["Masthead", "Sleeve", "Player"].map((part) => (
            <span key={part} className={"bounds " + part}>
              <b>{part}</b>
            </span>
          ))}
        </>
      )}
      {phase === 2 && (
        <div className="tree">
          <strong>Stereo.jsx</strong>
          {["Masthead", "Sleeve", "Player"].map((label, i) => (
            <div key={label} style={{ animationDelay: i * 0.15 + "s" }}>
              └　&lt;{label} /&gt;
            </div>
          ))}
          <pre>{sampleCode.split("\n").slice(6, 12).join("\n")}</pre>
        </div>
      )}
    </div>
  );
}
export function Demo() {
  const [phase, set] = useState(0);
  const [moving, move] = useState(false);
  const [paused, pause] = useState(false);
  const [dragging, drag] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  function scan() {
    pause(false);
    set(reduce() ? 3 : 1);
    move(!reduce());
  }
  useEffect(() => {
    if (!moving || paused) return;
    const timer = setTimeout(
      () => {
        if (phase === 2) move(false);
        set(phase + 1);
      },
      phase === 1 ? 1700 : 1400,
    );
    return () => clearTimeout(timer);
  }, [moving, phase, paused]);
  function dragFile(e: PointerEvent<HTMLButtonElement>) {
    if (!origin.current) return;
    const dx = e.clientX - origin.current.x,
      dy = e.clientY - origin.current.y;
    if (Math.hypot(dx, dy) > 5) drag(true);
    e.currentTarget.style.transform = `translate(${dx}px,${dy}px) rotate(-5deg)`;
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    e.currentTarget.style.transform = "";
    origin.current = null;
    drag(false);
  }
  return (
    <div
      className="scanner"
      data-drag={dragging}
      data-paused={moving && paused}
    >
      <div className="bed" ref={area}>
        <span className="register" aria-hidden="true" />
        <div className="window">
          <Scan phase={phase} />
        </div>
        <button
          className="grab-file"
          aria-label="Drag sample screenshot or press to scan"
          onPointerDown={(e) => {
            origin.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={dragFile}
          onPointerCancel={release}
          onPointerUp={(e) => {
            const rect = area.current!.getBoundingClientRect();
            if (
              dragging &&
              e.clientX >= rect.left &&
              e.clientX <= rect.right &&
              e.clientY >= rect.top &&
              e.clientY <= rect.bottom
            )
              scan();
            if (dragging) e.currentTarget.dataset.moved = "true";
            release(e);
          }}
          onClick={(e) => {
            if (!e.currentTarget.dataset.moved || !e.detail) scan();
            delete e.currentTarget.dataset.moved;
          }}
        >
          <GripVertical size={15} />
          <span className="tiny-print" />
          stereo.png
        </button>
        {dragging && <span className="drop-message">Release to scan</span>}
        <div className="crosshair" aria-hidden="true" />
      </div>
      <div className="scan-bar">
        <button
          className="scan-trigger"
          onClick={moving ? () => pause(!paused) : scan}
        >
          {moving ? (
            paused ? (
              <Play />
            ) : (
              <Pause />
            )
          ) : phase === 3 ? (
            <RotateCcw />
          ) : (
            <ScanLine />
          )}
          {moving
            ? paused
              ? "Resume"
              : "Pause"
            : phase === 3
              ? "Replay"
              : "Scan sample"}
        </button>
        <div role="group" aria-label="Demo steps">
          {steps.map((step, i) => (
            <button
              key={step}
              aria-label={step}
              aria-pressed={phase === i}
              onClick={() => {
                move(false);
                set(i);
              }}
            >
              <i />
              <span>{step}</span>
            </button>
          ))}
        </div>
        <span role="status" className="sr-only">
          {steps[phase]}
        </span>
      </div>
    </div>
  );
}

function Story() {
  const section = useRef<HTMLElement>(null);
  const [active, select] = useState(0);
  const [split, slide] = useState(50);
  const [count, update] = useState(0);
  useEffect(() => {
    const root = section.current!;
    function scroll() {
      if (reduce()) return;
      const r = root.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      select(
        Math.max(
          0,
          Math.min(3, Math.floor((-r.top / (r.height - innerHeight)) * 4)),
        ),
      );
    }
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        update(1);
        io.disconnect();
      }
    });
    io.observe(root.nextElementSibling!);
    return () => {
      window.removeEventListener("scroll", scroll);
      io.disconnect();
    };
  }, []);
  return (
    <>
      <section className="process" id="how-it-works" ref={section}>
        <div className="pin">
          <div>
            <h2>Inside the scan.</h2>
            {steps.map((step, i) => (
              <button
                key={step}
                aria-pressed={active === i}
                onClick={() => {
                  const r = section.current!.getBoundingClientRect();
                  if (!reduce())
                    window.scrollBy({
                      top: r.top + ((r.height - innerHeight) * (i + 0.25)) / 4,
                      behavior: "instant",
                    });
                  select(i);
                }}
              >
                <b>{step}</b>
                {active === i && (
                  <span>
                    {
                      [
                        "Bring a single screen or a handful of states. Paste straight from your clipboard.",
                        "See the hierarchy behind the image. Fine-tune a color, a font or one stubborn corner.",
                        "Follow the source as the page splits into reusable React components.",
                        "Press play on the record. In your own project, test the result at three widths before you export.",
                      ][i]
                    }
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="story-stage">
            <Scan phase={active} />
          </div>
        </div>
      </section>
      <section className="compare-print">
        <div>
          <h2>Lift the ink.</h2>
          <p>Drag the seam to reveal the JSX behind this sample.</p>
        </div>
        <div className="proof">
          <RecordShop />
          <pre style={{ clipPath: `inset(0 0 0 ${split}%)` }}>{sampleCode}</pre>
          <i style={{ left: split + "%" }} />
          <input
            type="range"
            aria-label="Compare screenshot and source"
            value={split}
            onChange={(e) => slide(+e.target.value)}
          />
        </div>
        <dl className="counts">
          {[
            [4, "screens per project"],
            [3, "preview widths"],
            [2, "export frameworks"],
          ].map(([n, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <span className="sr-only">{n}</span>
                <span
                  aria-hidden="true"
                  style={{ "--end": count ? Number(n) : 0 } as CSSProperties}
                >
                  {Array.from({ length: Number(n) + 1 }, (_, i) => (
                    <b key={i}>{i}</b>
                  ))}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

export function Home() {
  const [paused, pause] = useState(false);
  return (
    <Shell>
      <section className="lead">
        <div className="copy">
          <h1>
            <span>Pixels in.</span> <span>React out.</span>
          </h1>
          <p>
            Turn a screenshot into editable React and Tailwind. Refine it in
            chat, test it live, then take the code with you.
          </p>
          <div className="actions">
            {showcaseOnly ? (
              <a
                href={repository + "#workspace"}
                className="button primary magnet"
              >
                View workspace <ArrowUpRight />
              </a>
            ) : (
              <Link to="/app/new" className="button primary magnet">
                Start building <ArrowUpRight />
              </Link>
            )}
            <a href="#how-it-works">How it works ↓</a>
          </div>
        </div>
        <Demo />
      </section>
      <div
        className="ticker"
        role="region"
        aria-label="Example projects"
        tabIndex={0}
      >
        <div style={{ animationPlayState: paused ? "paused" : "running" }}>
          {[0, 1].map((i) => (
            <span key={i} aria-hidden={!!i}>
              Product pages　 ✳　 Mobile flows　 ✳　 Dashboards　 ✳　
              Portfolios　 ✳　 Checkout forms　 ✳　 Editorial layouts　 ✳　{" "}
            </span>
          ))}
        </div>
        <button
          aria-label={paused ? "Play ticker" : "Pause ticker"}
          onClick={() => pause(!paused)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      </div>
      <Story />
      <section className="answers" id="faq">
        <h2>Fine print.</h2>
        <div>
          {[
            [
              "What can I upload?",
              "Paste or drop up to four PNG, JPEG or WebP images, each up to 5 MB. Use designs you have permission to recreate.",
            ],
            [
              "Can I change just one part?",
              "With Gemini enabled, draw a region on the reference and describe the change. Each successful edit becomes a version you can compare or restore.",
            ],
            [
              "Who sees my screenshot?",
              "The configured AI provider receives your screenshot during generation. A shared link exposes one version’s preview and code. Your source images stay private.",
            ],
            [
              "What’s in the export?",
              "Choose Vite or Next.js, with JSX or TypeScript. The ZIP includes source files, dependencies in package.json and setup instructions.",
            ],
            [
              "Why does the preview show a preset?",
              "A local installation without a Gemini key generates an example project. Configure the server key to convert your own screenshots.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="closing">
        {showcaseOnly ? (
          <a href={repository + "#run-locally"}>
            Run locally <ArrowRight />
          </a>
        ) : (
          <Link to="/app/new">
            Your turn. <ArrowRight />
          </Link>
        )}
        <Link to="/terms">Terms of use</Link>
      </footer>
    </Shell>
  );
}
