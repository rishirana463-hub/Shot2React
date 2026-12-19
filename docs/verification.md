# Verification record · 19 December 2026

Local branch `codex/shot2react-production`, reviewed against `42420f6`. Windows PowerShell, Node 26.11.1, Chromium, embedded real PostgreSQL for API tests, PGlite for local workflows and Docker under WSL Ubuntu. There is no published release from this work.

## Evidence by phase

| Phase | Commands and observed results |
| --- | --- |
| 0 · Audit | `npm run dev` served the app. Typecheck and build passed. `npm test` passed 28 tests. Both original Playwright workflows passed after installing Chromium. Entry JS was 568.96 kB, 175.34 kB gzip. Audit found 18 issues including 3 critical and 9 high. |
| 1 · Generation | `npm test` passed 98 tests and `npm run build` passed. The Gemini SDK used controlled HTTP responses, a real static compiler and a separate real browser renderer test. Tested bounded repairs, cancellation, malformed output and visual plateau handling. |
| 2 · Evaluation | 107 tests and build passed. `npm run eval -- --provider fake` compiled and rendered 20/20 original synthetic fixtures. See [per-case report](evals/2026-12-19.md). |
| 3 · Studio | 124 tests, build and three Playwright workflows passed. Tested a two-image project, 50×40 crop from a 100×80 reference, scoped source replacement, version naming, compare, undo, export and mobile sign-out. |
| 4 · Privacy and reliability | 170 tests, build and three targeted Chromium workflows passed. Reproduced charge refunds after deletion, charging restores and duplicate retries before fixing them. Tested owner-only image signatures, EXIF removal, rejected foreign origins, expired sessions, share pinning and cross-user denial. `npm audit --audit-level=high` reached zero reported vulnerabilities. |
| 5 · Performance and DX | `npm test -- --maxWorkers=1` passed 185 tests in 22 files. A fresh Windows source copy passed `npm ci --no-audit --no-fund` and `npm run build`. Final entry JS measured 255.58 kB, 81.65 kB gzip. The separate Sandpack chunk remains 624.81 kB. `npm run eval:smoke` compiled and rendered 2/2 preset cases. |
| 6 · Local release checks | `npm run lint`, `npm run typecheck`, `npm run build` and `npm audit --audit-level=high` passed. `npm test -- --maxWorkers=1` passed 191 tests in 23 files including six Vercel configuration cases. The live gates below remain open. |

Resource contention produced timeouts in earlier parallel runs. The local verification used one Vitest worker and retained the original browser timeouts. Hosted Actions execution remains unverified.

## Browser and export evidence

- `npm run test:e2e` passed the four workflows present before the export test expanded. The expanded export file then passed the Next.js and Vite groups separately. The current seven scenarios were covered across these runs.
- The studio check at 390 and 1440 pixels now verifies rendered colors and visible pixels. Its previous heading-only check could pass behind a white Sandpack loading overlay. Providing the Sandpack layout anchor fixed the observed issue.
- Chromium checked 375, 768 and 1280 pixel preview widths and denied access to the parent cookies and local storage. Guest shares exposed only title, checked preview source and creation time. The workflow revoked a link and verified subsequent denial.
- Axe found no violations under the selected WCAG 2.1 A/AA rules on the tested screens and dialogs. Keyboard checks covered file selection, version selection and focus return. These checks do not establish screen-reader support or accessibility compliance.
- The data archive contained the account manifest and two private WebPs. Canceling deletion left the project accessible. Confirmed deletion removed the project, and account deletion ended the session. Separate desktop and mobile tabs also verified sign-out synchronization.
- `npx playwright test tests/e2e/export.spec.ts -g Next` and the corresponding Vite group exercised JSX and TSX ZIPs. Each installed, linted, built, rendered Tailwind styling and updated a React counter on click. Next.js 16.5.3 warns about React 18 compatibility. The StackBlitz form was intercepted locally, so third-party import remains unverified.

## Docker and database

Ran `docker build --network=host -f apps/api/Dockerfile -t shot2react-check .` with temporary Docker 29.10.2 and Buildx 0.39.1 under WSL. The final image used Node 22, ran as UID 1000 and had an executable startup script. The Git mode is 100755. The test verified 39 packaged files by checksum. The image was approximately 2.08 GB.

The default startup command with test settings applied all five migrations against isolated PostgreSQL 16.16. A repeat release had no pending migrations. Both health and readiness returned 200. Temporarily renaming the disposable reference table left health at 200 and changed readiness to 503, returning to 200 after restoration. Missing Gemini credentials blocked production startup, and an unreachable database prevented startup.

Docker's default seccomp profile blocked sandboxed Chromium on this host. With [Playwright’s v1.63.0 profile](https://github.com/microsoft/playwright/blob/v1.63.0/utils/docker/seccomp_profile.json) on a non-root container with networking disabled, Chromium 153.0.8010.12 launched with sandboxing enabled. The renderer matched a uniform-color control exactly. The control verifies the renderer only. The API now probes sandbox availability before starting a paid high-fidelity request. No permanent Docker service or images were left running.

## Model and release limits

The September sample report measured 0.6868 pixel similarity using an earlier fixture set and comparison method. The December sample yielded 0.6762 SSIM, 0.6943 pixel similarity, zero distinct axe violations on average, 99.6 mean Lighthouse performance and 1,078 ms median preset latency. These results cannot measure Gemini accuracy or the effect of a prompt change.

- `npm run eval -- --compare` stopped at configuration validation because `LLM_API_KEY` is absent. No matched model baseline, change attribution, latency, provider cost or empirical prompt rollback is available. The paired harness compares the initial analysis, planning and generation stages as a group.
- `node --import tsx tests/production-smoke.ts` stopped before making a network request because an HTTPS `WEB_ORIGIN` is absent. Render access, the actual API origin, managed database and private storage configuration are also missing. No Vercel or Render deployment was published.
- The standalone `@vercel/config` 0.16.3 CLI reported zero rewrites when loading the named config export. Direct validation of the [documented config export](https://vercel.com/docs/project-configuration/vercel-ts) with its static field validator and `@vercel/routing-utils` 6.6.4 produced both header rules, the filesystem handler, the API proxy and the SPA fallback using a test hostname. Verify the compiled routes on Vercel before promoting a release.
- Confirm the real host supports a sandboxed renderer. Verify the hosted rewrite, Secure cookies, Google OAuth, SSE flush and cancellation, proxy IP handling, object privacy and cleanup on the deployed system.
- Independent source review identified a missing automated Next.js build check and the risk of visual scoring reverting an intentional change. The new export checks passed. A provider regression failed with the original title before the fix and now retains the requested title. The guard catches exact reversions. Partial regressions and changes to shared components still need real-model assessment.
