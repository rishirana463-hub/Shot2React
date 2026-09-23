# Verification record — 23 September 2026

| Check | Result |
|---|---|
| TypeScript | Passed |
| Production web/API build | Passed |
| Vitest | 28 tests passed across 6 files |
| PostgreSQL quota concurrency | 10 parallel HTTP generation requests across 2 API instances; exactly the configured limit of 4 succeed |
| Release migrations | Actual release command runs `prisma migrate deploy`; fresh schema and repeat deployment both pass |
| API privacy/security | Cross-user endpoint matrix, exact public payload, pinned shares, revoke, limits, upload rejection, immutable restore, ratings, deletion cascades and storage retry pass |
| Browser workflow | Keyboard upload, generation, 375/768/1280 preview widths, background toggle without a new generation, keyboard timeline selection, arbitrary version diff, logged-out sharing and revoke pass |
| Sandpack isolation | Real rendered preview is cross-origin; parent cookies and parent storage inaccessible |
| Accessibility | Zero axe WCAG 2.1 AA violations on landing, registration, library, upload, loading/rendered workspace, diff dialog, settings, account dialog, shared page and report dialog; modal focus returns after Escape |
| ZIP export | Both JSX and TSX ZIPs extracted; `npm install`, `npm run build`, and `npm run dev` succeed; Chromium verifies rendered React and Tailwind styling |
| Dependencies | `npm audit --audit-level=high`: 0 vulnerabilities |

The core browser and export tests were verified individually after their final relevant changes. Axe is automated coverage, not a full manual accessibility certification. Browser previews depend on Sandpack and Tailwind CDN connectivity.

## Evaluation

20 original synthetic screenshot cases are present in `eval/screenshots/`. The sample-provider smoke run recorded 100% compile rate, 100% render-without-errors rate, 0.6868 mean pixel similarity, 1,115.5 ms median generation latency, and null token usage (the sample provider does not report tokens). This fixed sample provider returns a preset component; **these are not real-model quality numbers**.

Saved report: `eval/results/2026-09-23T14-17-37-098Z-v1-sample.json`.

The requested real Gemini run was attempted and stopped at configuration validation because `LLM_API_KEY` is absent. Configure that key privately and run `npm run eval -- --provider gemini --prompt v1` to obtain real metrics.

## Not yet verified

- Docker image build: Docker is unavailable on this workstation.
- Hosted Vercel rewrite, cookies, OAuth, streaming and visitor IP forwarding: no deployed hosts or credentials supplied. The rewrite destination deliberately uses a reserved `.invalid` hostname until the real Render service is provisioned.
- Provider quality/latency/token metrics: requires the real API key.

No production deployment was published.
