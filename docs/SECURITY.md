# Security (v2)

What the Django + React app does today. Each control has tests; none has had an external audit.

## Accounts and sessions
- Passwords: Argon2, Django validators (minimum 10 characters, common and numeric passwords refused).
- Session cookie: HttpOnly, SameSite=Lax, 72 h. In production also Secure and named `__Host-pow_session` (host-only, path `/`).
- CSRF: Django double-submit. The SPA reads the `csrftoken` cookie and sends `X-CSRFToken`; every state-changing request without it gets 403.
- Password reset: `POST /api/auth/password-reset` gives the same answer for any address (no account enumeration). The link is valid for one hour, works once, and ends other sessions.
- Email verification: a signed three-day link, invalid once the email changes. A company owner must verify before submitting the company for verification.
- Demo quick login exists only with `DEMO_LOGIN`; production forces it off.

## Abuse limits
- Rate limits on a shared Redis cache (fixed windows, 429 with `Retry-After`): login 10/min per IP and 20/h per address; register 10/h per IP; password reset 5/h per IP and 3/h per address; AI endpoints 60/min per user; public certificate verify 60/min per IP; uploads 30/h; reports 20/h; appeals 10/h.
- Client IP is `REMOTE_ADDR` unless `TRUSTED_PROXY_COUNT` is set for the proxies in front of Django.
- Uploads: a declared body above `MAX_UPLOAD_MB` + 1 MB is refused before it is read; streamed uploads stop at `MAX_UPLOAD_MB`; one file per request; files are checked by content signature (PDF, PNG, JPEG), hashed, and stored privately behind short-lived signed links.

## Secrets at rest
- OAuth tokens (GitHub, Figma, LinkedIn) are AES-256-GCM encrypted with versioned keys (`TOKEN_ENCRYPTION_KEYS`) and bound to their account. `manage.py rotate_token_key` re-encrypts them so an old key can be removed. Tokens are never returned by the API.
- OAuth connect state is single-use, stored as a SHA-256 hash, bound to the user, and expires after 10 minutes; GitHub uses PKCE.
- Audit logs scrub keys that look like tokens, secrets, passwords or cookies.

## Headers
- API: `Content-Security-Policy: default-src 'none'`, `Permissions-Policy`, nosniff, `X-Frame-Options: DENY`; HSTS and HTTPS redirect in production.
- SPA (`vercel.json`, and `web/nginx.conf` for Docker): `script-src 'self'` with no inline scripts, `connect-src 'self'`, `frame-ancestors 'none'`, HSTS, COOP.

## Database
- Every public table has row level security (a `post_migrate` hook enables it), so Supabase's API roles read nothing.
- `pow_ml_reader` (pow-ml training) has SELECT, through a policy, on exactly eight tables and no write rights.

## AI
- No external AI APIs; CI fails on any reference to one.
- Every score is labelled AI or Rules. A human makes every decision. Synthetic-trained models are refused in production (`AI_ALLOW_SYNTHETIC_MODELS` is forced off).

## Known gaps
- No external penetration test; no WAF beyond the host's.
- Email delivery depends on the SMTP provider configured at deploy.
- Admin accounts come from `ADMIN_EMAILS`; there is no second factor yet.
