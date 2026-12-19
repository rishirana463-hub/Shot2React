# Changelog

## Unreleased · 19 December 2026

- Added staged Gemini generation, checked React modules, self-review, bounded repair and optional browser-based visual corrections. Sample mode remains explicit.
- Added paired screenshot evaluation, offline rendering, SSIM, pixel comparison, axe, Lighthouse and a CI smoke command.
- Added multi-image projects, crop and design-token edits, prompt history, undo, named versions, side-by-side previews and Vite or Next.js starter exports.
- Improved mobile navigation, keyboard access and preview loading. Split the studio, Sandpack and ZIP code into on-demand bundles.
- Added private expiring image URLs, a data archive, stricter generated-code checks, request IDs, error tracking integration and database readiness.
- Fixed duplicate generation charges, quota refunds after deletion, restore charging and late session renewal after logout.
- Added local seeding, Linux container builds, CI checks and a hosted smoke command.

### Upgrade notes

Apply the three new release migrations for artifacts, references and quota accounting. Set the actual Render origin in Vercel and a secure web origin on Render. Existing versions stay in place. An older component may be unavailable for preview if it fails the new checks.

See [verification](docs/verification.md) for local evidence, renderer requirements and open release checks.
