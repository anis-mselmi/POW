# Security notes

Scope: hackathon prototype. The controls below are implemented and tested, but the system has **not** been audited and is not production-ready.

## Implemented

| Area | Control |
| --- | --- |
| Secrets | API keys and OAuth client secrets only in `server/.env` (gitignored). Nothing secret is bundled into the frontend; the only frontend env var is `VITE_APP_MODE`. |
| Passwords | scrypt (N=16384, r=8, p=1, 16-byte salt), timing-safe comparison. Minimum 10 characters. |
| Sessions | 32-byte random token in an `httpOnly`, `SameSite=Lax` cookie (`Secure` when `APP_ORIGIN` is https). Only the SHA-256 hash is stored server-side. Server-side expiry and logout. |
| CSRF | Non-GET requests must carry `x-pow-csrf: 1` (forces a CORS preflight cross-site), and are rejected if `Origin` is not `APP_ORIGIN`, an `ALLOWED_ORIGINS` entry, or this Vercel deployment's own URL. |
| Authorization | Every sensitive route checks the session and role **on the server**. The demo role switcher is UI only and grants nothing. Admin role only from `ADMIN_EMAILS`. |
| OAuth | Hashed, single-use, user-bound, 10-minute `state`; PKCE (S256) for GitHub; exact redirect URIs from `APP_ORIGIN`. |
| Token storage | AES-256-GCM with `TOKEN_ENCRYPTION_KEY`, per-token random IV and auth tag. Undecryptable tokens mark the connection expired. Tokens are never returned to the browser. |
| Revocation | Provider 401s and failed refreshes mark connections `revoked`/`expired`; disconnect calls the provider's revoke endpoint where one exists. |
| SSRF | User-supplied URLs are parsed with strict regexes; the server only calls fixed provider API origins built from the parsed parts. Company websites are DNS-resolved, never fetched. |
| Input validation | zod on every body and parameter; request body limit 512 KB; upload limit 10 MB; strings length-capped. |
| Uploads | Type sniffed from content (PDF/PNG/JPEG only), random storage keys, path-traversal guard, mode 0600, sanitised file names, attachment download with `nosniff` and a sandboxing CSP, access restricted to owner and admins, every view audited. |
| Rate limiting | Global 300/min; auth 10/min; matching 30/min; explain 15/min; evidence 20/min; uploads 10/min; reports 10/10 min. |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. |
| Logging | Fastify logger redacts `authorization`, `cookie` and `set-cookie`. Audit-log details are scrubbed of keys matching token/secret/password/cookie. |
| External content | Rendered as text by React (no `dangerouslySetInnerHTML`). External links use `rel="noreferrer noopener"`. |
| Demo/live separation | Live identities are never stored in localStorage and never merged with demo accounts. |

## Required configuration for anything beyond local use

- Set `TOKEN_ENCRYPTION_KEY`. Without it, development uses an ephemeral key and stored OAuth tokens become unreadable on restart. Production refuses to start without it.
- Serve over HTTPS (secure cookies) and set `APP_ORIGIN` accordingly.
- Use managed Postgres with backups via `DATABASE_URL`, and move uploads to private object storage.
- Rotate the Gemini key that was shared during development.

## Known gaps

- No email verification, password reset, MFA or account lockout (only rate limiting).
- No malware scanning of uploaded documents.
- No key-rotation tooling for `TOKEN_ENCRYPTION_KEY`.
- Rate limits are in-memory per process.
- The browser-side demo store is not a security boundary, and certificates are not signed.
