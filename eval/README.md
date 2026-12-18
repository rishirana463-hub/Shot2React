# Prompt evaluation

The 20 fixtures are original synthetic interfaces: two navbars, two heroes, two pricing pages, two login forms, two dashboards, two tables, two chats, two mobile screens, two settings pages, a gallery and an empty state. `cases.json` records dimensions, descriptions and source markup. Fixtures contain no user screenshots or third-party UI assets.

Regenerate a fixture with `node --import tsx eval/fixtures.ts table-invoices`. Omit the ID for the full corpus. The dense invoice case was expanded in December 2026.

Run from the workspace root with Node 22.12+ and Playwright Chromium installed.

| Command | Coverage |
| --- | --- |
| `npm run eval` | Gemini v2 high fidelity, all cases including Lighthouse |
| `npm run eval -- --compare` | Paired v1 single shot, v2 first valid draft, self-critique and final visual correction |
| `npm run eval -- --fast` | Gemini v2 through critique |
| `npm run eval -- --case mobile-shop` | One case, useful for a first real provider check |
| `npm run eval -- --smoke` | Two explicit sample cases without Lighthouse, for CI |
| `npm run eval -- --provider fake --skip-lighthouse` | Full sample validation of the visual and axe harness |

Real runs require the server-side `LLM_API_KEY` and use provider quota. The paired command shares intermediate outputs within one v2 generation. It compares the analysis, planning and code pipeline as a group to v1. It cannot isolate the effect of each individual prompt. Stage latencies and token counts are cumulative. Use matched case IDs and the same model to judge regressions. Review compile and render failures before comparing mean similarity.

The runner in `evals/` checks the requested syntax, bundles with esbuild and local Tailwind, and renders in an offline sandboxed Chromium context at the fixture viewport. It measures luminance SSIM over 8×8 windows, pixel similarity at a 0.1 threshold within 512×512, the number of distinct axe WCAG 2.1 A/AA rule violations and Lighthouse performance on a 0–100 scale. Lighthouse uses an in-memory response, so network delivery time is excluded.

The console prints Markdown. Each run writes JSON, Markdown, source and PNGs under ignored `eval/results/`. Failed cases stay in the rate denominators. Either rate below 90% or missing required measurements on a rendered case fails the command. Real quality comparisons require real model results.
