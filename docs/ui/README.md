# Shot2React redesign implementation plan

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
