import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Upload,
  Code2,
  Monitor,
  Pause,
  Play,
  Mountain,
  MousePointer2,
  Check,
  Image as Photo,
} from "lucide-react";
import { Shell } from "./components";

const snippet = `export default function Trail() {
  return (
    <main className="relative">
      <Mountain />
      <h1>Into the wild.</h1>
      <button>Explore trails</button>
    </main>
  )
}`;
export function Demo() {
  const [playing, setPlaying] = useState(
    () => !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const [tick, setTick] = useState(playing ? 0 : 135);
  const [explore, setExplore] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (media.matches) setPlaying(false);
    };
    media?.addEventListener("change", stop);
    return () => media?.removeEventListener("change", stop);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTick((t) => (t + 1) % 180), 50);
    return () => clearInterval(id);
  }, [playing]);
  const phase = tick < 36 ? 0 : tick < 110 ? 1 : 2;
  const stages = ["Screenshot", "React code", "Live preview"];
  return (
    <div className="demo" data-scene={phase}>
      <div className="landscape">
        <div className="chrome">
          <i />
          <i />
          <i />
          <span>{phase === 2 ? "localhost / trails" : "trailhead.png"}</span>
          {phase === 2 ? <Monitor size={15} /> : <Photo size={15} />}
        </div>
        <div className="poster">
          <svg
            viewBox="0 0 600 420"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="sky" x2="0" y2="1">
                <stop stopColor="#b7e4cb" />
                <stop offset=".57" stopColor="#fff3b7" />
              </linearGradient>
              <filter id="grain">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency=".58"
                  numOctaves="3"
                  stitchTiles="stitch"
                />
              </filter>
            </defs>
            <rect width="600" height="420" fill="url(#sky)" />
            <circle cx="435" cy="132" r="76" fill="#fffdcf" />
            <path
              fill="#acc983"
              d="M0 240L165 205 230 213 358 142 382 155 461 111 515 162 600 140V420H0Z"
            />
            <path
              fill="#6aa783"
              d="M0 278L180 217 264 240 398 189 420 191 540 105 600 137V420H0Z"
            />
            <path fill="#378573" d="M0 200Q150 196 328 295L600 165V420H0Z" />
            <path fill="#126456" d="M0 258Q170 215 380 338L600 227V420H0Z" />
            <path fill="#083f37" d="M0 293Q240 408 600 254V420H0Z" />
            {Array.from({ length: 78 }, (_, i) => {
              const x = i * 8,
                h = 10 + ((i * 71) % 37) + Math.pow(i / 78, 7) * 114;
              return (
                <path
                  key={i}
                  fill="#092f2c"
                  transform={`translate(${x} ${391 - (x * x) / 3200}) scale(${h / 80})`}
                  d="M0 -80l10 36 -5 -2 12 26 -7 -2 13 25H-23l12 -25 -6 2 12 -26 -5 2Z"
                />
              );
            })}
            <path fill="#092f2c" d="M0 390 Q300 390 600 277V420H0Z" />
            <rect width="600" height="420" filter="url(#grain)" opacity=".16" />
          </svg>
          <div className="trail">
            <Mountain /> Trailhead
          </div>
          <strong>{explore ? "Pine Ridge" : "Into the wild."}</strong>
          <button
            onClick={() => {
              setPlaying(false);
              setTick(135);
              setExplore(!explore);
            }}
          >
            {explore ? "Back to overview" : "Explore trails"}{" "}
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
      <div className="snippet" aria-hidden="true">
        <div>
          <Code2 size={15} /> Trail.jsx{" "}
          <span>{phase === 2 ? "✓ Built" : "React"}</span>
        </div>
        <pre>
          {snippet.slice(
            0,
            phase === 1
              ? Math.floor(((tick - 36) * snippet.length) / 74)
              : snippet.length,
          )}
          {phase === 1 ? "▍" : ""}
        </pre>
      </div>
      <div className="transport">
        {stages.map((stage, i) => (
          <button
            key={stage}
            aria-pressed={phase === i}
            onClick={() => {
              setTick([0, 70, 135][i]);
              setExplore(false);
              setPlaying(false);
            }}
          >
            {i < phase ? <Check size={13} /> : null}
            {stage}
          </button>
        ))}
        <button
          aria-label={playing ? "Pause demo" : "Play demo"}
          onClick={() => {
            setExplore(false);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
      </div>
    </div>
  );
}

export function Home() {
  return (
    <Shell>
      <section className="hero">
        <div>
          <div className="kicker">
            <Code2 size={18} /> React + Tailwind CSS
          </div>
          <h1>
            Turn screenshots into <em>React.</em>
          </h1>
          <p>
            Upload a design, get editable code, and see it run. Refine the
            details in chat and export a project you can build on.
          </p>
          <div className="hero-actions">
            <Link className="button primary" to="/app/new">
              Start building <ArrowRight size={18} />
            </Link>
            <a href="#how-it-works">How it works ↓</a>
          </div>
        </div>
        <Demo />
      </section>
      <section id="how-it-works" className="guide">
        <h2>From image to working UI</h2>
        <div>
          {[
            [
              Upload,
              "Bring a screenshot",
              "Drop or paste up to four views of your design.",
            ],
            [
              Monitor,
              "Check the result",
              "Review the source and test different device widths.",
            ],
            [
              MousePointer2,
              "Make it yours",
              "Describe changes, compare versions and export to Vite or Next.js.",
            ],
          ].map(([Icon, title, body]) => {
            const Symbol = Icon as typeof Upload;
            return (
              <article key={String(title)}>
                <Symbol size={23} />
                <h3>{String(title)}</h3>
                <p>{String(body)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <footer className="page-footer">
        <span>Community showcase · Projects coming soon</span>
        <Link to="/terms">Terms of use</Link>
      </footer>
    </Shell>
  );
}
