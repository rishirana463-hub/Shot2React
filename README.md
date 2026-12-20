# Shot2React

[![CI](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml/badge.svg)](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml)

Shot2React helps designers and developers turn screenshots into editable React and Tailwind projects. A creator can upload several states of a screen, ask for a targeted change, compare two versions, and take the result into a Vite or Next.js project.

**Local status** — Without a Gemini key you get a clearly marked sample component. Its layout is fixed, so different screenshots can give the same result. A configured key selects Gemini even if an old configuration specifies the sample provider. The [verification record](docs/verification.md) separates local test evidence from outstanding model and deployment checks.

![Shot2React landing page](docs/screenshot.png)

## Run locally

Use a current Node.js 22 LTS release (22.13 or newer) and npm. In the repository root run

```sh
npm ci
npx playwright install chromium
npm run dev
```

Open [the studio](http://127.0.0.1:5173). Vite proxies `/api` to Express on port 3001. PGlite keeps the local database in `.data/postgres` and the local object store uses `.data/images`. Run one local API against this directory at a time. Chromium is needed by visual comparison and the browser test suite.

To enable screenshot generation, create an ignored root `.env` using [.env.example](.env.example) as the variable list. Set `LLM_API_KEY` privately, choose `LLM_PROVIDER=gemini` to fail startup if the key is missing, and restart. Leave `SESSION_SECRET` unset locally to generate a private one on disk, or choose a unique random value. Keep API secrets out of Vite and browser code.

**Optional seed** — Before starting the server, set a local `SEED_PASSWORD` (10–128 characters) and run `npm run seed`. Sign in as `sample@example.test`. The seed creates a sample project with one version and consumes one local daily credit. Existing accounts stay unchanged. It declines production, external databases, private buckets and real providers.

## Creator workflow

1. Create an account. Open the command palette with **Ctrl/⌘ K**, then choose **New project**. Search your library by title or sort it by name or last update. Select, paste or drop up to four PNG, JPEG or WebP screenshots, each up to 5 MiB. The first sets the comparison view. Additional images describe related pages or states.
2. Choose JSX or TSX. **Fast** runs analysis, planning, generation, static checks and self-review. It verifies that the component mounts when a sandboxed Chromium worker is available. **High fidelity** also compares offline browser renders with the primary screenshot. Its first use checks for a sandboxed Chromium worker before contacting Gemini.
3. Inspect the preview at 375, 768 or 1280 pixels and switch between source files. At 1120 pixels and above, Split shows the chat, code and preview together. Drag either divider or focus it and use the arrow keys. Narrow screens use Preview and Code tabs. Ask for changes in chat, use a quick suggestion or retry with a reported compile or runtime error. In Gemini mode you can mark a region on a particular screenshot or edit detected fonts and colors. For a multi-file region edit only one planned module is replaced. Shared component edits can still affect multiple locations.
4. Name a version or compare two versions side by side. The gallery button in Version history switches from reference thumbnails with version colors to isolated live previews of visible revisions. Undo and restore append a version and preserve history. They cost no generation credit.
5. Share a read-only version, revoke it, or download its source. Vite and Next.js Pages Router archives include package scripts, Tailwind, ESLint, a README and an environment example. The explicit StackBlitz action sends the project source to a third party. Review generated code before running, uploading or publishing it.
6. Settings exports your profile, generation history, feedback, share metadata and private WebP files in a ZIP. The browser assembles the download in memory. Account deletion requires typing `DELETE`.

## How the project works

| Location | Responsibility |
| --- | --- |
| [apps/web](apps/web/src) | React, Vite, TanStack Query, Tailwind, responsive studio, isolated Sandpack preview and client-side ZIP export |
| [apps/api](apps/api/src) | Express routes, sessions, image processing, generation, storage, usage and cleanup |
| [packages/shared](packages/shared/src) | Zod schemas, typed project and version data, and SSE parser |
| [Prisma migrations](apps/api/prisma/migrations) | Additive SQL for PostgreSQL and local PGlite |
| [eval](eval/README.md) and [evals](evals) | Twenty original screenshot cases and the paired evaluation runner |
| [tests](tests) | Vitest, real PostgreSQL API tests, Playwright workflows, axe and exported starter checks |

The private generation endpoint reserves a quota slot in a PostgreSQL transaction. User and global locks protect the daily limits, which default to 10 per user and 1,000 overall. A stable UUID in `Idempotency-Key` lets the browser recover a completed request without buying another generation. Usage includes running and successful generations, excludes restores, and resets at midnight UTC. Deleting a project preserves the day’s charges. The cleanup job expires stale reservations and retries storage deletions every minute.

The [model adapter](apps/api/src/model.ts) sends structured responses to the [pipeline](apps/api/src/pipeline.ts). A matching full-reference analysis can be reused from the selected private version. New designs request a single App file. Existing projects can retain multiple modules. The generator checks imports and syntax, runs ESLint and bundles a standalone preview. Strict TSX type diagnostics appear as warnings unless they indicate broken imports. Up to three repairs receive the previous source and the check diagnostic. The third requests a simpler component in the same language. If the final attempt fails, expand **Preview check details** in the workspace. A broken optional revision leaves the last verified draft intact. High fidelity keeps the highest measured score across the draft, self-review and up to two visual corrections, stopping at a plateau. Small visual changes may still conflict with a requested edit. The SSE response sends stage updates during generation and source chunks after validation. A slow client pauses the producer.

High-fidelity scoring uses a separate worker and sandboxed browser. Generated code never executes in the API process. The interactive preview uses a cross-origin Sandpack iframe and needs Sandpack and Tailwind CDN connectivity. [Security notes](docs/security-review.md) explain what leaves the application and which controls depend on the hosts.

## Verification and evaluation

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run eval:smoke
npm run test:e2e
npm audit --audit-level=high
```

Tests start an isolated PostgreSQL server or use an isolated schema in `TEST_DATABASE_URL`. The migration test runs the release script twice. End-to-end tests use an independent sample-mode API and install generated starter dependencies in temporary directories. On constrained machines, run `npm test -- --maxWorkers=1` and run browser checks separately.

With a real key, `npm run eval -- --case mobile-shop` checks one case and `npm run eval -- --compare` runs the paired corpus. These calls consume provider quota. See [the evaluation guide](eval/README.md), [sample harness results](docs/evals/2026-12-19.md) and [change log](CHANGELOG.md). Standard estimated usage for the default model uses the [Gemini pricing table](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite). Set both per-million token rates for a different model or agreement. A missing rate gives an unknown estimate.

## Deploy to Vercel and Render

The [Render blueprint](render.yaml) specifies a single paid Starter API instance. No service is created by local builds. Keep one API replica while IP rate limits use process memory. The browser reaches Render through a same-origin Vercel rewrite.

| Where | Required settings |
| --- | --- |
| Render | `NODE_ENV=production`, HTTPS `WEB_ORIGIN` set to the frontend origin without a trailing slash, a unique `SESSION_SECRET` of at least 32 characters and managed `DATABASE_URL` |
| Render | `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-3.5-flash-lite`, `LLM_API_KEY`, and the quota limits in [.env.example](.env.example) |
| Render | Private `STORAGE_BUCKET`, S3-compatible `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY`. Limit access to the application bucket. |
| Vercel | Set `RENDER_API_ORIGIN` to the API service’s actual HTTPS origin under `onrender.com`, without a path or trailing slash. No API secrets go here. |
| Optional Google sign-in | Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALLBACK_URL` on Render. Register the exact frontend origin followed by `/api/auth/google/callback`. |

1. Choose the frontend domain and provision the database and private bucket. Build the API from the repository root with `docker build -f apps/api/Dockerfile -t shot2react-api .`. The production container runs as a non-root user. It runs `prisma migrate deploy` before starting Express. The standalone command `npm run migrate` requires `DATABASE_URL` in the process environment. Back up and baseline any pre-Prisma nonempty database before the first release.
2. Deploy the API with the [blueprint](render.yaml). Check `/api/health` for process liveness and `/api/ready` for database connectivity and required schema. Readiness does not contact Gemini or object storage.
3. Use Vercel Root Directory `apps/web`, framework Vite, with access to workspace files outside that directory. [vercel.ts](apps/web/vercel.ts) uses [Vercel’s programmatic configuration](https://vercel.com/docs/project-configuration/vercel-ts) to validate the API origin and set the proxy, security headers and SPA fallback. Configure the origin before building.
4. Verify a sandboxed browser can launch on the chosen renderer host. This machine required [Playwright’s seccomp profile](https://playwright.dev/docs/docker#crawling-and-scraping) for the container renderer. If the host blocks the sandbox, high fidelity stops before the model call and the user can choose Fast. Keep sandboxing enabled.
5. With `WEB_ORIGIN` set to the deployed web origin, run `node --import tsx tests/production-smoke.ts`. This explicit live check creates a disposable account, submits a synthetic screenshot to the configured Gemini model, checks persistence and the visible preview, and deletes the account. It consumes a real generation. Separately verify OAuth, cancellation through the proxy, visitor IPs, object privacy, report handling and retention. See [release evidence](docs/verification.md).
