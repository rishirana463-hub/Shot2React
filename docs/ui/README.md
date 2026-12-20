# Shot2React UI

Open the [comparison viewer](index.html) locally for the current redesign, **The Dissection**. The [creative brief](brief.md) describes the three concepts. The [two-pass review](critique.md) records the design decisions, checks and limitations. The PNGs and plan below document the earlier design at `f9cbf8a`.

## New Project

Compare the [dark](index.html#new-project-dark) or [light](index.html#new-project-light) theme in the local viewer. Each pair shows the same empty upload state in Chromium with the isolated test server. Its demo banner reflects the test configuration.

| Width | Dark | Light |
| --- | --- | --- |
| 390 px | [Before](new-project-before-dark-390.png) · [After](new-project-after-dark-390.png) | [Before](new-project-before-light-390.png) · [After](new-project-after-light-390.png) |
| 820 px | [Before](new-project-before-dark-820.png) · [After](new-project-after-dark-820.png) | [Before](new-project-before-light-820.png) · [After](new-project-after-light-820.png) |
| 1440 px | [Before](new-project-before-dark-1440.png) · [After](new-project-after-dark-1440.png) | [Before](new-project-before-light-1440.png) · [After](new-project-after-light-1440.png) |

The Studio preview uses the original 1100 × 800 form & field sample. The Dashboard preview uses the [Pulse analytics fixture](../../eval/screenshots/dashboard-metrics.png). Both actions add the displayed PNG to the uploader.

## Earlier redesign implementation plan

## Audit
Playwright at 390, 820 and 1440 CSS pixels, signed out and with an isolated local account.

1. A full-height sidebar reserves a quarter of the tablet before the product has been introduced.
2. The landing headline never names the output. The primary action sits across the page.
3. Two static mockups leave the conversion sequence unclear and push the result below the fold on phones.
4. Sign-in repeats generic copy and loses its example entirely on tablet.
5. The library puts a long introduction ahead of search and provides no sorting.
6. Preview and source are mutually exclusive even on a wide monitor.
7. Busy states show one message without context for the remaining stages.
8. The same preset warning competes with the project name, the prompt and the quota.
9. Identical timeline dots make it hard to locate a revision. Diff columns lack local version headings.
10. Region selection requires redrawing or numeric edits. Token inputs give no combined preview.

## Global constraints and design system
Keep immutable versions, server permissions, keyboard forms, private image delivery, sandboxing and explicit paid actions. No new dependencies. Baseline production JS + CSS across all chunks is 1,540,483 bytes or 453,211 gzip. Stay within 10%.

Use forest ink on cool mist with saturated emerald actions and citron highlights. Night surfaces use blue-green charcoal, pale text and mint links. DM Sans 14/16 body, 20/28/44 headings and fluid 44–88 display. DM Mono 12/14 for source and metadata. Use a 4px spacing grid, 8px controls, 16px panels and 24px illustrations. Reserve elevation for floating examples and dialogs. Use 180ms entrances and 260ms viewport changes. Respect reduced motion and allow stopping the demo.

## Steps and review focus
- Capture the original routes and test the new keyboard flow, split controls, prompt and token feedback against the old UI.
- Replace navigation and the static landing example. Verify shortcut handling and account flows.
- Sort the project collection across cursor boundaries. Verify duplicate titles.
- Add desktop splits, stage feedback, timeline, local editors and export styling. Verify preview isolation and quota behavior.
- Check lint, types, Vitest, Playwright, responsive screenshots, dark contrast and production asset sizes.


## Results

The desktop workspace now shows chat, highlighted source and a live preview together. Split mode starts at 1120px. Smaller windows keep the two viewing tabs and stack the composer below the preview on phones. Live history thumbnails are opt-in to limit concurrent sandbox instances. The selected colors and fonts update the token preview locally. Regenerate submits one explicit request.

The production build emitted 1,559,129 bytes of JS and CSS across all chunks (+1.21%), or 459,653 bytes compressed separately with Node gzip (+1.42%). The baseline used the same calculation. Fonts and third-party sandbox downloads are excluded from both totals.

### Screenshot index

| Screen | 390 px | 820 px | 1440 px |
| --- | --- | --- | --- |
| Landing | [before](landing-before-390.png) · [after](landing-after-390.png) | [before](landing-before-820.png) · [after](landing-after-820.png) | [before](landing-before-1440.png) · [after](landing-after-1440.png) |
| Sign-in | [before](login-before-390.png) · [after](login-after-390.png) | [before](login-before-820.png) · [after](login-after-820.png) | [before](login-before-1440.png) · [after](login-after-1440.png) |
| Empty library | [before](empty-before-390.png) · [after](empty-after-390.png) | [before](empty-before-820.png) · [after](empty-after-820.png) | [before](empty-before-1440.png) · [after](empty-after-1440.png) |
| Library | [before](library-before-390.png) · [after](library-after-390.png) | [before](library-before-820.png) · [after](library-after-820.png) | [before](library-before-1440.png) · [after](library-after-1440.png) |
| Workspace | [before](workspace-before-390.png) · [after](workspace-after-390.png) | [before](workspace-before-820.png) · [after](workspace-after-820.png) | [before](workspace-before-1440.png) · [after](workspace-after-1440.png) |
| Compare | [before](compare-before-390.png) · [after](compare-after-390.png) | [before](compare-before-820.png) · [after](compare-after-820.png) | [before](compare-before-1440.png) · [after](compare-after-1440.png) |
| Region | [before](region-before-390.png) · [after](region-after-390.png) | [before](region-before-820.png) · [after](region-after-820.png) | [before](region-before-1440.png) · [after](region-after-1440.png) |
| Design tokens | [before](tokens-before-390.png) · [after](tokens-after-390.png) | [before](tokens-before-820.png) · [after](tokens-after-820.png) | [before](tokens-before-1440.png) · [after](tokens-after-1440.png) |
| Export | [before](export-before-390.png) · [after](export-after-390.png) | [before](export-before-820.png) · [after](export-after-820.png) | [before](export-before-1440.png) · [after](export-after-1440.png) |
| Dark workspace | [after](night-after-390.png) | [after](night-after-820.png) | [after](night-after-1440.png) |
| Command palette | [after](commands-after-390.png) | [after](commands-after-820.png) | [after](commands-after-1440.png) |

Baseline screens use commit 7158204. The before workspace shows Sandpack loading. The after workspace waits for visible preview content. The region and token comparisons use fixture analysis and a private example screenshot. Their baseline dialogs were captured separately from the original code. The dark workspace and command palette are new.

Run `$env:CAPTURE_UI="1"; npx playwright test audit.spec.ts` in PowerShell to refresh the after images. The test uses an isolated account with the preset generator and intercepts configuration and project data for the Gemini-only dialogs. It checks page errors, width overflow and selected axe WCAG A/AA rules. These checks do not establish full WCAG conformance or live Gemini quality.
