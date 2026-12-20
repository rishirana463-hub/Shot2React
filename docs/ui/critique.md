# The Dissection · Two visual reviews

[Open the comparison viewer](index.html) locally. It includes the previous design, [first pass](proof1/) and [second pass](proof2/). The PNGs named “after” in the parent directory are the previous release. All new captures use sample accounts and project assets.

## Scoring

These are my design judgments on a 1–10 scale. Read the five numbers in order as **distinctiveness, hierarchy, motion, polish, human authorship**. The last answers “Would this pass as AI-generated?” A 10 means the work feels specific to this product, a 1 means it could be any generated template. The numbers describe the rendered experience and the evidence visible in each pass. They are not user-study results.

| Screen or state | First pass | Second pass | What changed or held up |
|---|---|---|---|
| [Landing](proof2/landing-820.jpg) | 9 / 7 / 8 / 7 / 9 | 9 / 9 / 9 / 9 / 9 | At [820px](proof1/landing-820.jpg) the controls fell below the fold. Putting copy and actions next to the headline makes the full player visible. |
| [Demo and story](proof2/story-390.jpg) | 9 / 8 / 7 / 7 / 9 | 9 / 8 / 9 / 9 / 9 | Pausing used to restart the sequence. Resume now keeps the current step. The tree reveals JSX line by line. Reduced motion leaves the story under manual control. |
| [Slider, counts and FAQ](proof2/faq-390.jpg) | 8 / 8 / 8 / 7 / 8 | 8 / 8 / 8 / 8 / 8 | Screen readers get the final counts. The stationary project ticker accepts keyboard focus. The [slider](proof2/slider-390.jpg) keeps a visible focus ring. |
| [Sign in](proof2/login-1440.jpg) and [registration](proof2/register-390.jpg) | 8 / 9 / 8 / 8 / 8 | 8 / 9 / 8 / 8 / 8 | The form comes first on phones. The playable record anchors the spread on desktop. [Error example](proof2/error-390.jpg). |
| [Library](proof2/library-1440.jpg) | 8 / 8 / 8 / 8 / 8 | 8 / 8 / 8 / 8 / 8 | Alternating columns suit wide artwork. The [live preview](proof2/live-820.jpg) can be pinned by keyboard. One project leaves a generous blank column. |
| [Empty and loading](proof2/empty-1440.jpg) | 8 / 8 / 8 / 7 / 8 | 8 / 8 / 8 / 8 / 8 | Capped the empty-state demo at 550px. The [loading grid](proof2/loading-820.jpg) reserves the two column widths. |
| [Upload](proof2/upload-1440.jpg) | 8 / 9 / 8 / 8 / 8 | 8 / 9 / 8 / 8 / 8 | A ruled drop area carries the registration motif, leaving output choices visible alongside it. |
| [Workspace](proof2/workspace-1440.jpg) | 8 / 7 / 8 / 7 / 8 | 9 / 9 / 8 / 9 / 9 | The first desktop capture retained [Preview](proof1/workspace-1440.jpg) from mobile. Selected Split for the second pass. Fixed a stationary pointer overriding keyboard inspection. [Linked source](proof2/linked-1440.jpg). |
| [Night workspace](proof2/night-1440.jpg) | 8 / 8 / 8 / 7 / 8 | 8 / 9 / 8 / 8 / 8 | Replaced residual green editor accents. The sandbox preserves the generated design's own colors. |
| [Generation](proof2/scan2-390.jpg) | 9 / 8 / 7 / 7 / 9 | 9 / 9 / 9 / 8 / 9 | [Early boundaries](proof1/scan1-1440.jpg) crossed content. Prefer gutters before strong edges. Sections move into place at full contrast. |
| [Timeline and compare](proof2/diff-1440.jpg) | 8 / 7 / 8 / 7 / 8 | 8 / 9 / 8 / 8 / 8 | Restored selected revision details below the strip. Captured two different revisions to replace the [empty comparison](proof1/diff-1440.jpg). Narrow diffs still require horizontal scrolling. |
| [Region](proof2/region-390.jpg) | 9 / 8 / 8 / 8 / 9 | 9 / 8 / 8 / 8 / 9 | A moving outline separates the selection from the dimmed image. Numeric controls provide a precise alternative to dragging. |
| [Tokens](proof2/tokens-390.jpg) | 8 / 8 / 8 / 8 / 8 | 8 / 8 / 8 / 8 / 8 | The color strip expands the active swatch. Type and color can be previewed before regenerating. |
| [Export](proof2/export-390.jpg) | 8 / 9 / 8 / 8 / 8 | 8 / 9 / 9 / 8 / 8 | A compact choice keeps ZIP first. [Paper burst](proof2/celebration-1440.jpg) follows a successful first download in the browser profile. |
| [Commands](proof2/transition2-390.jpg) | 8 / 9 / 8 / 8 / 8 | 8 / 9 / 8 / 8 / 8 | The input stays fixed while matches enter in sequence. Arrow keys cycle through matches and search. |
| [Settings](proof2/settings-820.jpg) | 8 / 9 / 8 / 8 / 8 | 8 / 9 / 8 / 8 / 8 | The ruled sections keep quota, profile and account actions separate. |
| [Shared preview](proof2/shared-1440.jpg) | 8 / 8 / 8 / 8 / 8 | 8 / 8 / 8 / 8 / 8 | Retained a quiet frame around the read-only version. The second capture waits for the sandbox to finish loading. |

## Motion and measurement

The viewer can step through individual frames at **390 × 844, 820 × 940 and 1440 × 940** CSS pixels. Desktop evidence is saved at 1100px wide. The files are samples of motion, so their spacing varies with browser load.

- **Hero** · [sweep](proof2/hero0-1440.jpg), [regions](proof2/hero2-1440.jpg), [tree](proof2/hero3-1440.jpg), [JSX](proof2/hero4-1440.jpg), [player](proof2/hero5-1440.jpg). The tablet sequence now stays in one viewport.
- **Generation** · [first scan](proof2/scan0-820.jpg), [planning](proof2/scan1-820.jpg), [generation](proof2/scan2-820.jpg), [late sweep](proof2/scan3-820.jpg). To photograph rapid stages, Playwright paced a local preset response and supplied stage events. The real editor uses server progress. This does not measure Gemini timing or fidelity. Gated token and region dialogs use test configuration and sample analysis.
- **Commands** · [opening](proof2/transition0-390.jpg), [results](proof2/transition1-390.jpg), [settled](proof2/transition2-390.jpg). The stagger is most legible on the phone. The focus target stays in place.

During one 3.8-second replay per width in local headless Chromium, requestAnimationFrame averaged **60 callbacks/s** at each width. Median intervals were 16.7ms. The 95th percentiles were 16.7ms at 390 and 16.8ms at 820 and 1440. This measures hero frame scheduling on this machine. Other hardware, sandbox startup and user-generated applications may perform differently.

The Vite entry changed from 260,849 to 265,865 bytes uncompressed, **+1.92%**. The allowed maximum is 299,976 bytes. Sandpack and JSX parsing are deferred until a preview is needed. That preview chunk remains substantial at about 946kB uncompressed. The inspector links matching combined JSX up to 80,000 characters and 4,000 lines. Individual file views, transformed previews and larger files retain normal source viewing. Images that disallow pixel reads get the sweep without inferred regions.

## Verification

- Lint, type checking and production build passed. Vitest passed 199 tests in 24 files with two workers. The workspace fixture waits for the lazy sandbox to mount before advancing its simulated debounce clock.
- All ten Playwright cases passed across runs. The full suite passed four exported-starter install, lint, build and interaction cases. After the pointer fix, all six browser workflow cases passed together, including the previously failing bidirectional inspector check, first ZIP feedback, privacy confirmations, reduced motion, keyboard controls and axe checks.
- I opened the comparison viewer in Chromium at all three widths, checked its default images decoded without horizontal overflow, and verified all 215 referenced screenshot paths. An independent code review found no blocking issue. Automated contrast checks cover the exercised states only. Screen-reader testing, physical device testing, real-provider quality and deployed behavior remain unverified.
