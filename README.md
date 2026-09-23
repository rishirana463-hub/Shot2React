# Shot2React

### From screenshot to React. Refine it, share it, make it yours.

[![CI](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml/badge.svg)](https://github.com/rishirana463-hub/Shot2React/actions/workflows/ci.yml)
![React 18](https://img.shields.io/badge/React-18-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169e1?logo=postgresql&logoColor=white)

Shot2React turns UI screenshots into React + Tailwind components with streaming AI generation, a live preview, and a version history you can return to. Upload a design, refine it in plain language, share a read-only preview, or download a runnable Vite project.

Built for frontend learners exploring how interfaces work, freelancers turning mockups into prototypes, and product teams testing ideas.

[Quick start](#run-locally) · [Features](#features) · [Architecture](#architecture) · [Testing](#verification) · [Deployment](#deploy-vercel-web--render-api)

![Shot2React landing page](docs/screenshot.png)

> **Project status:** Runs locally in sample mode without an API key. Real screenshot generation requires a Gemini API key. Deployment configuration is included; no hosted demo is currently published. See the [verification record](docs/verification.md) for tested behavior and remaining infrastructure checks.

## Run locally

**Prerequisites:** Node.js 22 or newer and npm. Docker is optional; the default local setup uses embedded PostgreSQL and private disk storage.

```sh
git clone https://github.com/rishirana463-hub/Shot2React.git
cd Shot2React
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The default local provider is `fake`, so the sample mode works without an API key. Set `LLM_PROVIDER=gemini` and `LLM_API_KEY` in `.env` to enable screenshot-aware Gemini generation. Local data is persisted in `.data/` (a small embedded Postgres database and image store); production can use `DATABASE_URL` and S3-compatible storage.

Create an account, choose **New project**, and upload a PNG, JPG, or WebP screenshot. Sample mode returns a preset component so you can explore preview, versions, sharing, and export before configuring AI.

To enable real generation, copy `.env.example` to `.env`, set the following values, and restart the server:

```dotenv
LLM_PROVIDER=gemini
LLM_MODEL=gemini-2.5-flash
LLM_API_KEY=your-provider-key
```

Keep `.env` private. The browser never receives the provider key. [`.env.example`](.env.example) documents optional Google OAuth, database, storage, and quota settings.

Useful checks:

```sh
npm run typecheck
npm test
npm run build
```

FR-06 / FR-08 tests run with `npm test`. They launch an isolated real PostgreSQL server locally (no Docker needed), or use `TEST_DATABASE_URL` in CI. A generated schema keeps fixtures separate from existing tables. The concurrency test sends 10 parallel generation requests across two API instances and asserts exactly 4 complete, with all remaining requests rejected by the daily quota. Additional checks cover the user-row lock, daily window, failed/canceled quota release, stale cleanup, library search/rename/delete, thumbnails, pagination, and the usage UI.

Quota reservation locks the user row, counts `streaming` and `succeeded` rows in the UTC day, and inserts the reservation in one `READ COMMITTED` transaction. A separate lock protects the global cap. Cleanup runs at startup and every minute; only `streaming` rows older than five minutes become `failed`. `/api/me` returns `{user, usage: {used, limit, resetsAt}}`; `UsageMeter` refreshes during generation, periodically, on window focus, and at the daily reset. The project library uses private image URLs and automatically refreshes saved changes.

## Features

- Email/password auth with persistent server-side sessions and optional Google OAuth.
- PNG, JPG, and WebP upload by picker, drag-and-drop, or paste, with magic-byte validation, decoding, EXIF rotation, downscaling, and private storage.
- Streaming generation and cancellation, transactional daily quota reservation, stale-generation cleanup, repair retry, and server-side AST safety validation.
- Sandpack preview in a cross-origin iframe, preview/code tabs, 375/768/1280px viewports, light/dark preview backgrounds, compile/runtime-error “Fix with AI”, and feedback.
- Project library with search, rename, delete, version timeline, diff, restore, share/revoke, read-only public pages, reports, and Vite starter export.

Generated code remains untrusted. It is never executed by the API, and the API only permits the React/lucide imports and browser-safe subset needed by the isolated preview.

## Demo

![Demo GIF placeholder: upload, generate, refine, and share](docs/demo-placeholder.svg)

Replace this placeholder with `docs/demo.gif` showing upload → streamed generation → preview → refinement → sharing.

## Architecture

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query, Framer Motion |
| Preview and export | Sandpack, JSZip, line-level version diffs |
| API | Express, Zod, streaming SSE, Argon2id sessions |
| Data | PostgreSQL, Prisma migrations, S3-compatible object storage |
| AI | Gemini provider adapter and deterministic sample provider |
| Quality | Vitest, Supertest, Playwright, axe-core, esbuild, pixelmatch |

```text
apps/web/         React application and ZIP export
apps/api/         Authentication, generation, storage, migrations
packages/shared/ Request schemas and streaming utilities
tests/           Unit, PostgreSQL integration, and browser tests
eval/            20 screenshot cases and evaluation runner
docs/            Security review and verification evidence
```

```mermaid
flowchart LR
  Browser[React / Vite on Vercel] -->|same-origin /api rewrite|API[Express on Render]
  Browser -->|isolated preview|Sandpack[Cross-origin Sandpack iframe]
  API -->|sessions, quota locks, versions|DB[(Managed PostgreSQL)]
  API -->|private screenshots|Storage[(S3-compatible bucket)]
  API -->|image + instructions|Model[Gemini]
  Model -->|streamed source|API
  API -->|SSE|Browser
  Cleanup[Every-minute cleanup] --> DB
  Cleanup -->|retry object deletions|Storage
```

`apps/web` contains the application and client ZIP export. `apps/api` owns authentication, private storage, generation and validation. `packages/shared` holds request schemas and SSE parsing. Prisma manages release migrations; runtime SQL uses `pg` to make row locking explicit. Local development bootstraps the same migration SQL in embedded PostgreSQL. Generated code executes only in a browser preview, never in the API process.

Repairs use the same iteration endpoint and preserve the original version. Restore also inserts a new version. Generation format, responsive option and instructions remain attached to each version. Diff accepts two version selections; viewport/background controls do not call the generator. Ratings are upserted per user/generation. Shares are pinned to a successful version and expose only `{code,title,createdAt}`; revocation and reports are supported.

Account and project deletion first commit database removal and a durable storage-deletion record, then remove image objects. Storage failures are retried by the minute cleanup job. A pending deletion response does not restore access to deleted data. Backups remain subject to the infrastructure provider's retention policy.

## Verification

Use Node 22 or newer. Install browser dependencies once:

```sh
npm ci
npx playwright install chromium
npm run typecheck
npm test
npm run test:e2e
npm run build
npm audit --audit-level=high
```

The PostgreSQL suite executes the actual `apps/api/release.mjs` migration command twice against an isolated schema, then tests concurrent quotas, ownership on every scoped route, private thumbnails, share pinning/revocation, restore, ratings and complete account deletion including a simulated storage outage. Browser checks cover core pages with axe WCAG 2.1 AA rules, dialog focus return, preview widths, separate-origin cookie/storage protection, logged-out sharing, and rendered output. ZIP tests extract both JSX and TSX starters into temporary directories, run `npm install`, `npm run build` and `npm run dev`, and assert rendered text and Tailwind styling. Automated accessibility checks supplement, rather than replace, manual assistive-technology testing.

See [the line-by-line security review](docs/security-review.md) for implementation evidence and infrastructure checks. CI includes the PostgreSQL service, audit, typecheck, tests, build and browser checks; Dependabot is configured weekly.

## Evaluation

```sh
node --import tsx eval/fixtures.ts
npm run eval -- --provider gemini --prompt v1
```

Configure `LLM_API_KEY` privately in `.env` before running the real provider. The [evaluation guide](eval/README.md) explains the original 20-case fixture set, pixel comparison, metrics and 90% compile gate. Results live in `eval/results/`. The available sample-provider smoke run compiled and rendered 20/20 cases; those results are harness verification and are **not real-model quality numbers**. The real-provider run is pending credentials.

## Deploy: Vercel web + Render API

1. Provision managed PostgreSQL and a private S3-compatible bucket. Copy environment names from `.env.example` into the API host's secret settings. Set a random `SESSION_SECRET` of at least 32 characters, `LLM_PROVIDER=gemini`, `LLM_API_KEY`, `DATABASE_URL`, storage settings, and `WEB_ORIGIN=https://your-web-domain`. Keep API secrets out of Vite environment variables.
2. Create a Render service using `render.yaml`. The Docker context is the repository root and Dockerfile is `apps/api/Dockerfile`. The API binds to `0.0.0.0` in production. Use one instance until IP rate limits use a shared store. Health check: `/api/health`.
3. Every container startup runs `apps/api/start.sh`: `release.mjs` invokes **`prisma migrate deploy`**, fails startup on migration errors, then starts the API. Production does not run bootstrap DDL. For an existing nonempty database created before Prisma migration tracking, back it up and baseline the initial migration before using this release process; do not blindly reset it.
4. Create a Vercel project with Root Directory `apps/web`, framework Vite, and access to files outside the root so npm workspaces resolve. `apps/web/vercel.json` supplies SPA routing, security headers and the `/api/:path*` rewrite. **Replace its reserved `.invalid` API destination with the actual Render hostname before deploying.** No live hostname has been provisioned by this task.
5. Set Google OAuth credentials and callback `https://your-web-domain/api/auth/google/callback` if using Google login. Register that exact callback in Google configuration.
6. On the deployed hosts, verify login cookies, logout, Google OAuth, streaming heartbeats/cancel through the Vercel rewrite, public shares, and genuine client IP handling. Confirm the bucket is not public and assign an owner to review abuse reports. These checks require deployed hosts and credentials and have not run locally.

The container files are prepared; a Docker image build remains unverified on this workstation because Docker is unavailable. No deployment has been published. The release migration command itself is verified against real PostgreSQL by the integration suite.
