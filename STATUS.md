# pow v2 — STATUS

- Current phase: **Phase 1 done** (monorepo and backend skeleton). Phase 2 is next, once the blockers below are cleared.
- Branch: `v2` (pushed to origin). `main` untouched.
- Released pow-ml version: unknown. `anis-mselmi/pow-ml` does not exist on GitHub, so its CHANGELOG, README, STATUS and `pow_ml` contract could not be read. The event mapping and AI endpoints in `docs/V2_PLAN.md` are provisional.

## What works (verified locally)
- `web/`: frontend moved from the repo root with `git mv` (history kept). npm workspace `@pow/web`. Typecheck, ESLint, 59 unit tests, production build, and the existing Playwright demo-flow spec (1 passed) all green. Root tests: 63 passed, 1 skipped (legacy server and shared tests, `vitest.config.ts`).
- `backend/`: Django 5.2 + Django Ninja skeleton on Python 3.12 (uv). Settings split into `base`, `dev` and `prod`. Ninja API at `/api/` with `/api/health` and `/api/health/ready` (DB check), OpenAPI at `/api/docs`. Celery app wired. Ruff, ruff format, mypy (strict) and pytest all green: 3 tests, `manage.py check` clean, prod `check --deploy` warnings only.
- `docker-compose.yml` (postgres pgvector, redis, backend, worker, beat), `Makefile`, `backend/Dockerfile`, `backend/.env.example`.
- `.github/workflows/ci.yml`: backend (Postgres + Redis services), web, a backend-scoped AI-SDK grep, and E2E. YAML validated.

## Not verified here
- Docker is not installed, so `docker compose up` and the Dockerfile build are untested. CI runs the backend job with Postgres and Redis services; the compose file is untested.
- The CI backend job's Postgres-dependent code (readiness DB check) is untested locally: no PostgreSQL on this machine.
- The `no-external-ai` CI check is scoped to `backend/` only. `web/src` still contains Gemini references (`LiveAccountPage.tsx`, `LandingSections.tsx`) until Phase 7 removes them; the check expands then.
- The CI `e2e` job runs the same spec that passed locally.

## Not done in Phase 1 (by decision)
- `pow-ml` editable dependency: not added. The repo is missing (see Blocked). Adding it later needs `pow-ml` in `pyproject.toml` under `[serve]`.
- The `ai` app: deferred to Phase 6, when the contract is readable.
- The legacy `server/` and `shared/`: kept until Phase 8, when parity tests exist. `shared/challenge-risk.ts` is still imported by two pages through the `@shared` alias.
- Root `vercel.json` now points `outputDirectory` at `web/dist`. The Vercel setup is unverified, since there is no Vercel project in this session.

## Blocked
- `gh` CLI not installed (`winget install --id GitHub.cli`, then `gh auth login`). The draft PR `v2 → main` depends on it.
- `anis-mselmi/pow-ml` not found on GitHub. Run the pow-ml session's Step 0 first. Phase 6 (AI) cannot start without its contract.

## Open decisions
- See `docs/V2_PLAN.md` §9.

## Open contract requests
- None yet (`docs/CONTRACT_REQUESTS.md`).
