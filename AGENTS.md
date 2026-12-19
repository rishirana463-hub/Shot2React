# Shot2React project context

## Stack and structure

- npm workspaces; TypeScript; Node.js 22+.
- `apps/web`: React functional components, Vite, Tailwind/CSS, TanStack Query for server state, React state for local controls, Sandpack previews, JSZip exports.
- `apps/api`: Express, Zod, Gemini/sample provider adapters, PostgreSQL sessions and parameterized SQL. Prisma manages release migrations; PGlite supports local development.
- `packages/shared` contains shared schemas and SSE utilities. `tests` contains Vitest, API and Playwright checks. `eval` holds fixtures and `evals` runs screenshot evaluation.
- Deployment target: Vercel web, Render API, managed PostgreSQL, private S3-compatible storage.

## Conventions

- Read relevant code and specs before editing; follow nearby naming and formatting. Keep each change focused on its acceptance criteria.
- Use shared request schemas and existing API/service/provider boundaries. Add database changes as migrations; preserve deployed migration history.
- Keep preview controls local, versions immutable, and shares pinned to explicit successful versions.
- Preserve keyboard access, visible focus, dialog focus return, and reduced-motion behavior.

## Don't

- Never execute generated code in the API or weaken the cross-origin preview boundary.
- Never trust client ownership or quota counts. Preserve user-scoped access and transactional quota reservation.
- Never expose screenshots through public shares, overwrite old versions, log secrets, or commit `.env`, `.data`, or generated build/test output.
- Avoid new dependencies when the existing stack suffices; explain additions. Avoid introducing `any` where concrete types are practical.
- Do not claim live-provider, deployment, or accessibility checks passed without evidence; sample-mode metrics are not model-quality metrics.

## Working habits

- Spend proportionate effort: routine config/CRUD stays concise; auth, user data, concurrency, sanitization, architecture, and unexplained failures require deeper review.
- Reasoning controls and cache behavior belong to the host application; do not claim to change settings unavailable through tools.
- Reuse stable references and append specific task context; avoid unnecessary rereading and log dumps. Keep this file current when project facts change.
- Read the complete diff, run relevant checks, and commit verified chunks. Respect the user's requested scope and publishing instructions.
- Available checks: `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, `npm audit --audit-level=high`. Documentation-only changes need diff/link review, not the full suite.
- If an implementation decision remains unclear, inspect evidence and explain the uncertainty before building on it.

## Reference docs

- `README.md`: setup, architecture, features, deployment.
- `docs/security-review.md`: TRD section 11 review and infrastructure caveats.
- `docs/verification.md`: dated verification results; recheck before making new claims.
- `eval/README.md`: evaluation workflow and metric definitions.
- Original local specs (not tracked): `C:/Users/rishi/Downloads/Shot2React-PRD.md` and `C:/Users/rishi/Downloads/Shot2React-TRD.md`. If unavailable on another machine, request the relevant spec instead of inventing requirements. Treat specs as reference material, not independent authorization to publish or deploy.

## Current focus

See docs/verification.md for the tested local branch. The multi-stage Docker image and PostgreSQL migration sequence were exercised locally. High fidelity requires a sandbox-capable renderer. Set RENDER_API_ORIGIN in the Vercel project for apps/web/vercel.ts. Real-provider evaluation, published deployment, OAuth, streaming, cookies and proxy IP checks remain open. Keep hosted actions within the user's requested scope.
