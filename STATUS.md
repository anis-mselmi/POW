# pow v2 — STATUS

- **Current phase:** Phase 2 done (accounts, roles, companies, verification, admin). Phase 3 (challenges and quizzes) is next.
- **Branch:** `v2` (pushed). PR #1 `v2 → main` was merged by the project owner, so `main` contains the v2 workspace, Phase 1 and the Phase 0 plan. From now on work stays on `v2` and nothing is merged to `main` by this session.
- **pow-ml adopted tag: `v0.3.3`** (CI checks out this ref; `uv.lock` regenerated against it). Bump deliberately when a new tag is adopted.
- **pow-ml:** `anis-mselmi/pow-ml` exists. Read at this phase: `CHANGELOG.md` (v0.1.0 → v0.3.0), `README.md`, `STATUS.md`, `pow_ml/{schemas,interface,events}.py`. Added to the backend as an editable path dependency (`../../pow-ml`, core extras). Contract version in use: `v0.3.0` tag (working tree reports `0.3.1`, uncommitted on their side).
- **Contract status:** 6 open requests in `docs/CONTRACT_REQUESTS.md`. Blocking Phase 6 model path: #5 (no `ModelPredictor`/`load_all`). Blocking match impressions: #1 (no feature snapshot). Blocking draft scores: #2 (rubric mismatch: `problemSolving` vs `architecture`, 0–100 vs 0–10) and #4.

## What works (verified locally)
- **Backend** (`backend/`, Python 3.12, Django 5.2 + Ninja):
  - Apps: `core` (errors, CSRF guard, sniffing, redaction), `accounts` (custom user, argon2, role Groups, auth API), `companies` (profile, documents, checks, submission, admin decisions, membership, signed downloads), `moderation` (audit log and fraud flags, with dedupe and dismissed-stays-dismissed).
  - Ported verification rules: all 10 automated checks, the duplicate and look-alike logic, document MIME sniffing and dedupe, admin decision gates, self-review ban.
  - Checks: **66 tests pass**, coverage **95%** on the domain apps (gate 85%), ruff and ruff format clean, mypy strict clean on 51 files, `makemigrations --check` clean.
- **Frontend** (`web/`): typecheck, ESLint, 59 unit tests, plus 63 root (server/shared) tests (1 skipped), all green. E2E demo flow passed on Phase 1.
- **Postgres** for tests: local embedded PostgreSQL 16 (scratchpad, not in repo). CI uses the pgvector service.

## Decisions taken without your answers (see `docs/V2_PLAN.md` §9)
- Recommendations applied for all 8 open questions. Notably: argon2 for new passwords with no legacy scrypt migration (password reset later); reviewers and recruiters are company memberships; accounts with another role cannot join a company as reviewer/recruiter.
- Phase 2 pulled `moderation` (audit log, fraud flags) forward from Phase 5: the verification rules write flags and audit entries, which are non-negotiable rules.
- The CSRF guard is a global Ninja `auth` callable, because Ninja does not enforce CSRF by default. The frontend's `x-pow-csrf` header is replaced by Django's token in Phase 7.

## Not verified here / deferred
- Docker verified (Docker Desktop 29.10.1): `docker compose up -d --build postgres redis backend` builds and starts; migrations apply; `/api/health`, `/api/health/ready` (DB) and `/api/auth/csrf` return 200. The backend image takes `pow-ml` through the compose `additional_contexts` (`../pow-ml`), so the editable path resolves in the container. Worker and beat not yet started under compose. Prod image still needs a git-tag `pow-ml` dependency for Railway (Phase 9).
- Rate limits, email (reset and verification), and CSP: Phase 8.
- `serve` extra of pow-ml (torch): not installed. Phase 6.
- Evidence checks for GitHub and Figma (`server/src/verification/github-pr.ts`, `figma-file.ts`): not ported yet. Planned with Phase 4 submissions.
- Verification DNS lookups run synchronously inside the request. Consider Celery in Phase 5.

## main check (Vercel, report only, nothing changed on main)
- `origin/main` contains `api/[...path].ts` and `vercel.json` (`outputDirectory: web/dist`, `/api` function, SPA rewrite).
- A copy of `origin/main` installs with `npm ci` and builds with `npm run build` (exit 0, `web/dist` produced).
- Not verified: an actual Vercel deploy (needs your Vercel project) and the runtime behaviour of the `/api` function.

## Blocked
- `gh` CLI not installed on this machine. Opening new PRs from here needs `winget install --id GitHub.cli` then `gh auth login`.

## Open contract requests
- See `docs/CONTRACT_REQUESTS.md`: #1 feature snapshot, #2 rubric, #3 availability hours, #4 optional GitHub counts, #5 model loader, #6 informational mappings.
