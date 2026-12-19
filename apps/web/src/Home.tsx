import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Upload,
  ImagePlus,
  Code2,
  Sparkles,
  Check,
  Plus,
  Layers,
  ShieldCheck,
  Monitor,
  MousePointer2,
  Leaf,
} from "lucide-react";
import { Shell, StudioSample } from "./components";

export function Home() {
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
          <div className="shot-card">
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
          </div>
          <div className="transform-arrow">
            <Sparkles size={23} />
            <ArrowRight size={21} />
          </div>
          <div className="result-card">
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
          </div>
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
