# Security and privacy review

Reviewed locally on 19 December 2026 against the application source, PostgreSQL tests, Chromium workflows and isolated Docker runs.

| Boundary | Enforced behavior | Remaining risk or verification |
| --- | --- | --- |
| Account access | Argon2id hashing, a dummy check for unknown logins, verified Google email, state validation and session regeneration. Postgres sessions use HttpOnly and SameSite=Lax cookies, with Secure in production. Late touches update only existing unexpired sessions. | Check OAuth callbacks and cookies through the production proxy. |
| Browser requests | A single configured web origin receives credentialed CORS grants. Unsafe requests reject foreign origins, cross-site Fetch Metadata, and same-site requests without an origin. The API accepts JSON or bounded multipart on project creation. | Browser access assumes a same-origin proxy. Origin checks supplement authentication. Non-browser clients may omit both headers. |
| Ownership | Server queries scope project, version, naming, image, restore, feedback, account archive and share management to the session user. Identity changes clear cached projects and pending uploads. | Tests include cross-user denial, sign-out and stale sessions. A disconnected tab may show already-rendered content until it reconnects. |
| Images | Up to four PNG, JPEG or WebP files, 5 MiB each. Magic bytes, a 40-million-pixel decoder cap, EXIF rotation, maximum 1600-pixel edges, private WebP re-encoding and random object names. Time-windowed signed links require the owner session and expire within 20 minutes. The authenticated original image route remains available for account downloads. | Verify private bucket ACLs and retention. There is no anonymous screenshot endpoint. |
| Model and preview | Images and model text are untrusted. The model has no execution tools. Constrained paths, local imports, AST checks, ESLint, TypeScript and bundling precede preview. Dangerous globals, DOM writes, network-bearing CSS and native form submission are restricted. Older standalone versions get a separate checked preview. | Static checks cover a subset of JavaScript. Keep cross-origin sandboxing and review exported code before running it. |
| Renderer | A credential-restricted worker builds a preview for an offline, sandboxed Chromium context. Network and WebSocket routes are blocked. The API process never executes generated JavaScript. The interactive Sandpack iframe cannot access the parent cookies or storage in the Chromium check. | A host that blocks Chromium sandbox launch cannot run high fidelity. Sandpack receives generated source and loads dependencies externally. Generated text may reproduce private screenshot content. |
| Quota and reliability | PostgreSQL user and global locks protect UTC reservations across processes. Completed requests replay by owner, key and input. Restores are free. Daily usage survives project deletion. Account deletion anonymizes the remaining daily total. Cleanup reclaims stale streaming reservations after five minutes. | The cap counts generations, not provider dollars. One generation may make several paid calls, including calls in a failed or canceled job. |
| Rate limits | 300 API requests per minute per IP, 12 generation attempts per minute, 60 public requests per minute and 30 auth attempts per 15 minutes. | Test IP forwarding through both hosts. Counters are per process. Use shared counters before scaling replicas. |
| Sharing and removal | Random 128-bit tokens pin successful versions. The read response includes only code, project title and creation time. Revoked and unknown tokens both return 404. Project and account deletion queue object removal transactionally and retry failed deletes each minute. | Revocation cannot remove prior copies. Backup retention is controlled by the hosts. ZIP export uses browser memory and a series of authenticated requests, so a large account can hit memory or request limits. |
| Logging | Pino records a server-generated request ID. Serializers omit headers and query strings and mask share tokens. An optional second argument to createApp receives only request ID, failure category and status. | No external error tracker has been connected. Inspect infrastructure logs and configure retention before release. |

Users can report public shares. A restricted database operator can review reports with

```sql
SELECT r.id, r.created_at, r.reason, r.share_id, s.project_id
FROM reports r JOIN shares s ON s.id = r.share_id
ORDER BY r.created_at;
```
