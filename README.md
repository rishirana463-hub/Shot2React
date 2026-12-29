<div align="center">

# Shot2React

**Turn screenshots into editable React and Tailwind projects.**

[Upload a screenshot](https://shot2react.vercel.app/app/new) · [Run locally](#run-locally) · [Workspace](#workspace) · [Deployment](#deployment)

[![CI](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml/badge.svg)](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml)

</div>

[![Shot2React demo showing the interactive Stereo Dept. record player](docs/shot2react-demo.png)](https://shot2react.vercel.app/)

Open **[New project](https://shot2react.vercel.app/app/new)**, sign in or create an account, and choose a screenshot. Select JSX or TSX, click **Create project**, then **Generate**. The hosted workspace uses Gemini in Fast mode.

To explore without signing in, use **Scan sample** on the [home page](https://shot2react.vercel.app/). This plays an interactive example in your browser.

## Workspace

![The local studio showing a form & field reference, JSX source, version history and a mobile preview](docs/shot2react-workspace.png)

1. **Bring a reference.** Drop, paste or select up to four PNG, JPEG or WebP files, each up to 5 MiB. The first image is the primary view. The others can show related screens or states.
2. **Choose your output.** Pick JSX or TSX, toggle responsive layout and describe any changes. Check the result at 375, 768 and 1280 pixels.
3. **Refine the details.** With Gemini enabled, select a region or adjust detected colors and fonts. Compare versions side by side and restore an earlier one without spending a generation credit.
4. **Take the code with you.** Download a Vite or Next.js Pages Router starter, or share a read-only link pinned to one version. Revoke the link when the review is over.

| New project | Region editing |
| --- | --- |
| [![Screenshot uploader, output options and sample gallery](docs/ui/new-project-after-light-1440.png)](docs/ui/new-project-after-light-1440.png) | [![Selecting part of a dashboard for a targeted edit](docs/ui/proof2/region-1440.jpg)](docs/ui/proof2/region-1440.jpg) |

[More screenshots](docs/ui/README.md) · [Version comparison](docs/ui/proof2/diff-1440.jpg) · [Export options](docs/ui/proof2/export-1440.jpg)

## Run locally

Use Node.js 22.13 or newer and npm. Run these commands from a terminal.

```sh
git clone https://github.com/rishirana463-hub/Shot2React.git
cd Shot2React
npm ci
npx playwright install chromium
npm run dev
```

Open [localhost on port 5173](http://127.0.0.1:5173), create an account and choose **New project → Studio → Use sample screenshot**. Select **Create project**, then **Generate**.

| Mode | Setup | What to expect |
| --- | --- | --- |
| Local sample | No API key | A fixed example component for exploring the workflow, regardless of the screenshot. |
| Gemini · Fast | Set a server key | Screenshot analysis, React generation, static checks and review. A sandboxed browser checks rendering when available. |
| Gemini · High fidelity | Server key and sandboxed Chromium | The renderer compares the output to your reference and keeps the best measured revision. Extra passes use more provider quota. |

### Enable Gemini

Create a `.env` file in the repository root using [the example](.env.example) as a guide. Set `LLM_API_KEY` privately and restart the server. Set `LLM_PROVIDER=gemini` to make startup fail if the key is missing. A configured key always selects Gemini.

> [!IMPORTANT]
> Gemini receives the supplied images during generation. Only use screenshots you have permission to process. Keep API keys out of Git and all `VITE_*` variables. Review generated code before running it or sending it to StackBlitz.

<details>
<summary>Local storage, ports and optional seed data</summary>

Vite proxies `/api` to Express on port 3001. PGlite stores local data in `.data/postgres` and the local object store uses `.data/images`. Run one local API against this directory at a time. Leave `SESSION_SECRET` unset locally to generate a private one on disk.

Before starting the server, set a local `SEED_PASSWORD` (10–128 characters) and run `npm run seed`. Sign in as `sample@example.test`. The seed creates a sample project with one version and consumes one local daily credit. Existing accounts stay unchanged. The seed declines production, external databases, private buckets and real providers.

</details>

## How the project works

| Location | Responsibility |
| --- | --- |
| [apps/web](apps/web/src) | React, Vite, TanStack Query, Tailwind, responsive studio, isolated Sandpack preview and client-side ZIP export |
| [apps/api](apps/api/src) | Express routes, sessions, image processing, generation, storage, usage and cleanup |
| [packages/shared](packages/shared/src) | Zod schemas, typed project and version data, and SSE parser |
| [Prisma migrations](apps/api/prisma/migrations) | Additive SQL for PostgreSQL and local PGlite |
| [eval](eval/README.md) and [evals](evals) | Twenty original screenshot cases and the paired evaluation runner |
| [tests](tests) | Vitest, real PostgreSQL API tests, Playwright workflows, axe and exported starter checks |

<details>
<summary>Generation checks, quotas and preview isolation</summary>

The private generation endpoint reserves a quota slot in a PostgreSQL transaction. User and global locks protect the daily limits, which default to 10 per user and 1,000 overall. A stable UUID in `Idempotency-Key` lets the browser recover a completed request without buying another generation. Usage includes running and successful generations, excludes restores, and resets at midnight UTC. Deleting a project preserves the day’s charges. The cleanup job expires stale reservations and retries storage deletions every minute.

The [model adapter](apps/api/src/model.ts) sends structured responses to the [pipeline](apps/api/src/pipeline.ts). A matching full-reference analysis can be reused from the selected private version. New designs request a single App file. Existing projects can retain multiple modules. The generator checks imports and syntax, runs ESLint and bundles a standalone preview. Strict TSX type diagnostics appear as warnings unless they indicate broken imports. Up to three repairs receive the previous source and the check diagnostic. The third requests a simpler component in the same language. If the final attempt fails, expand **Preview check details** in the workspace. A broken optional revision leaves the last verified draft intact. High fidelity keeps the highest measured score across the draft, self-review and up to two visual corrections, stopping at a plateau. Small visual changes may still conflict with a requested edit. The SSE response sends stage updates during generation and source chunks after validation. A slow client pauses the producer.

High-fidelity scoring uses a separate worker and sandboxed browser. Generated code never executes in the API process. The interactive preview uses a cross-origin Sandpack iframe and needs Sandpack and Tailwind CDN connectivity. [Security notes](docs/security-review.md) explain what leaves the application and which controls depend on the hosts.

</details>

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

## Deployment

### Hosted studio on Vercel

The live site serves the web app and Express API from one Vercel project with the root directory set to `apps/web` and access to the parent workspace. The build bundles the API for a Node function. Keep `VITE_SHOWCASE_ONLY` unset in production.

1. Connect a Neon database and a **private** Vercel Blob store to production. Use the pooled `DATABASE_URL` for the service and run `npm run migrate` with the direct connection before deploying. Blob uses `BLOB_STORE_ID` with Vercel's runtime identity.
2. Set `SHOT2REACT_API=vercel`, `WEB_ORIGIN` to the exact HTTPS origin, and configure server secrets `SESSION_SECRET` (at least 32 random characters) and `LLM_API_KEY`. Set `LLM_MODEL`, `FREE_DAILY_LIMIT` and `GLOBAL_DAILY_GENERATION_CAP` to match the provider budget.
3. Deploy from the repository root and verify `/api/ready`. With `WEB_ORIGIN` set to the deployed URL, run `node --import tsx tests/production-smoke.ts` for a real generation with a disposable account.

Set `LLM_FALLBACK_MODEL=gemini-3.1-flash-lite` to retry a failed step on a backup Gemini model during temporary service outages. Recovery uses the same generation credit. A temporary outage during optional review keeps the checked draft. Mixed-model runs record the final model and omit the cost estimate.

Large upload batches are compressed in the browser to fit the hosted request size. The server still validates and re-encodes images. High fidelity requires a separate sandboxed browser host. Database reservations enforce generation limits across instances. IP throttling is per instance and cleanup runs on incoming requests.

### Optional interactive demo on Vercel

For a static preview, set `VITE_SHOWCASE_ONLY=1` before building. This skips account requests, redirects private routes to the demo and omits the API proxy. No database or provider credentials are needed.

### Full studio on Vercel and Render

For this separate API deployment, leave both `VITE_SHOWCASE_ONLY` and `SHOT2REACT_API` unset and supply a valid `RENDER_API_ORIGIN`.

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
