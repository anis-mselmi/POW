# Deploying POW on Vercel

One Vercel project serves both parts:

- **Frontend:** the Vite build (`dist/`) as static files, with an SPA fallback so client routes like `/challenges/ch-react-auth` work on refresh.
- **API:** `api/[...path].ts`, a single Node.js function running the same Fastify app as local development (`server/src/vercel.ts`). It answers every `/api/*` route. The browser sees one domain, so the session cookie and OAuth callbacks need no CORS.

Configuration lives in `vercel.json` (build command, output directory, function limits, rewrites, security headers).

## Demo mode only (no backend)

1. Import the GitHub repo in Vercel. The framework is detected as **Vite** and `vercel.json` supplies the rest.
2. Deploy. `VITE_APP_MODE` defaults to `demo`, so the API function is never called.

## Live mode

### 1. Database (required)

Vercel functions have no persistent disk, so the embedded PGlite database cannot be used. Create a Postgres database with the **pgvector** extension, for example:

- **Neon** (Vercel Marketplace integration; sets `DATABASE_URL` automatically), or
- **Supabase** (use the *pooled* connection string, port 6543).

On first start the API creates the tables and runs `create extension if not exists vector` (both providers allow this). Migrations run under a Postgres advisory lock, so parallel cold starts are safe.

### 2. Environment variables (Project → Settings → Environment Variables)

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_APP_MODE` | yes | `live`. Build-time: redeploy after changing it. |
| `DATABASE_URL` | yes | Postgres with pgvector. The API refuses to start on Vercel without it. |
| `TOKEN_ENCRYPTION_KEY` | yes | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Required on Vercel. |
| `ADMIN_EMAILS` | recommended | Emails that receive the admin role when they register. |
| `GEMINI_API_KEY` | for AI matching | Server-side only. Never prefix it with `VITE_`. |
| `APP_ORIGIN` | optional | Defaults to `https://$VERCEL_PROJECT_PRODUCTION_URL`. Set it if you use a custom domain; OAuth callbacks are built from it. |
| `ALLOWED_ORIGINS` | optional | Extra origins accepted by the CSRF check (comma-separated). The deployment's own preview URLs are allowed automatically. |
| `GITHUB_*`, `FIGMA_*`, `LINKEDIN_*` | optional | See `REAL_INTEGRATIONS.md`. Callback: `https://<your-domain>/api/integrations/<provider>/callback`. |

### 3. What changes automatically on Vercel

- **Documents:** stored in Postgres (`evidence_blobs`, `bytea`) instead of the filesystem. They stay private and are served only through the access-checked download route; there are no public file URLs.
- **Upload limit:** 4 MB, because Vercel rejects request bodies over 4.5 MB. A higher `MAX_UPLOAD_MB` is refused at start-up.
- **Cookies:** `Secure` (the app origin is https).
- **Database pool:** 3 connections per function instance.

### 4. Check it

Open `https://<your-domain>/api/health`. It should report `"database": "postgres"` and, with a key, `"embeddings": true`. If configuration is missing, every API route returns `503 server_misconfigured` with the reason, and the header shows **Live · API down**. Nothing falls back silently.

## Known limits on Vercel

- **Rate limits** are in memory per function instance, so they are weaker than on a single server. Use Vercel Firewall rules or a shared store (e.g. Upstash Redis) for strict limits.
- **Cold starts** create the database pool and check migrations: roughly a few hundred ms extra on the first request.
- **Function duration** is capped at 30 s (`vercel.json`). AI ranking of 12 challenges takes about 2 s uncached, and cached results are near-instant.
- **The demo workflow** (challenges, submissions, certificates, pipeline) still lives in each visitor's browser, as in local development. See `FEATURE_STATUS.md`.

## Supabase (dev and demo database)

Status: project `pow-dev` (region `eu-central-1`, free plan) exists and has pgvector enabled. The database password, migrations and storage are not configured yet.

Environment variable **names** (values live only in `backend/.env`, which is git-ignored):

- `DATABASE_URL`: Postgres URL. Use the session pooler (port 5432) for migrations. For production, the transaction pooler (port 6543) with prepared statements turned off.
- `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`, `SUPABASE_STORAGE_BUCKET`: django-storages against the private bucket `pow-private`.
- `PG_READER_DATABASE_URL`: connection for the read-only role used by pow-ml's extractor. It is never stored in the repository.

Rules:

- Row-level security is enabled on every public table with no policies, so the anon key reads nothing.
- Upload files are private and reached only through signed URLs.
- The free tier pauses after about a week of inactivity. Resume the project before a demo.
- Synthetic data (`seed_synthetic`) must never be published as real data. Purge it with `purge_synthetic --confirm`.
