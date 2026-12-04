# pow v2 — STATUS

## Current state
- **Phase:** 6 done (AI integration). Phase 7 (frontend migration) in progress: the foundation is done (typed API client generated from the backend schema, CSRF handling, query provider). No page has been migrated yet; the marketplace is the first one.
- **Branch:** `v2` only. `main` holds the v0 app and the merged v2 workspace (PR #1). Nothing is merged to `main` from this work.
- **CI access:** `anis-mselmi/pow-ml` must stay public for the GitHub Actions checkout (it was made private once and every run failed). Confirmed green on `12158c6` and `ff60346` after making it public again.
- **pow-ml pin:** `v0.5.0`. CI checks out this tag, and `backend/uv.lock` is regenerated against it with `--locked`. Bump it deliberately when a new tag is adopted.
- **Contract:** requests #1–#4 are done (see `docs/CONTRACT_REQUESTS.md`). #5 (model loader) is still open: pow-ml has no `pow_ml.serving.load_all` yet, so `AI_BACKEND=model` falls back to rules with a logged reason.
- **Verification (backend):** 274 tests, 96.6% coverage on the domain apps (gate 85%), ruff, strict mypy (130 files), no pending migrations. Also run in a fresh clone with `--locked`.

## Phase summary
- **Phases 0–1:** audit and plan (`docs/V2_PLAN.md`), monorepo (`web/` workspace), Django skeleton, docker-compose, CI.
- **Phase 2:** accounts (argon2, role Groups, engineer profile with weekly hours), companies (profile, documents, checks, membership, signed downloads), admin verification, audit log, fraud flags.
- **Phase 3:** challenges (marketplace, apply, save, owner management), quizzes (9 banks, server-side timer and grading), events validated against `pow_ml.events`.
- **Phase 4:** submissions (workspace, submit, GitHub and Figma evidence checks), reviews (1–5 criteria), certificates (HMAC verification codes, public verify).
- **Phase 5:** recruitment (pipeline rules, invitations, offers), notifications, moderation (risk indicators ported from `challenge-risk.ts`, reports, appeals, batch scan).
- **Phase 6:** AI (one predictor surface, rules backend, fallback, routing, skill levels, match impressions, evaluation and draft events on the contract's 0–100 scale).

## Decisions to confirm (owner)
- **Rubric scale.** The reviewer UI scores 1–5 in steps, and the overall percent is the mean ÷ 5. The contract takes 0–100, so the app sends `score × 20`, which reproduces the app's overall percent exactly. pow-ml's v0.5.0 notes say the app is already 0–100; that is not what the UI does. Change the UI to 0–100 in Phase 7 if you prefer.
- **Skill levels.** The predictor returns 0–1; the contract wants 1–5. The app maps `1 + 4 × level` and sends it as `evidence: verified`. Not documented upstream.
- **Quiz difficulty.** Per-question difficulty is a placeholder: single 2, multiple 3, code 4.
- **Offers.** `hired` requires an `Offer` record; the legacy store had none.
- **Vacancies** are not modelled, so the hiring-without-vacancy rule flags every hiring challenge (low risk).
- **Match impressions** are logged only when the predictor returns a feature vector, which the rules predictor does. No snapshot is invented.

## Known gaps and deferred
- **Phase 7 (frontend):** foundation done: `web/openapi.json` exported from Django, `web/src/api/schema.ts` generated (`npm run gen:api`, openapi-typescript 6 because v7 needs TypeScript 5), `api/client.ts` (openapi-fetch with Django CSRF), `api/query.ts` (TanStack Query). Pages still read `src/data/` and the browser store until migrated. The `x-pow-csrf` header is replaced by Django's CSRF token. The quiz page sends `time_ms` per answer and reads its timer from `deadline_at`.
- **Phase 8:** rate limits (auth, AI, reports), email (reset, verification), CSP, and removal of the legacy `server/` and `shared/` after parity.
- **Phase 9:** Railway worker and beat, a production image with a pinned pow-ml tag (the dev image uses the local path), Vercel `/api` rewrite, docs.
- **Not built:** OAuth connections (GitHub and Figma authorship stays "unverified"), company suspension, scheduled fraud scan (command only), Celery beat, self-declared skills.
- **Not verified:** the worker and beat containers under compose, and the seed run inside the container.
- **Assumption:** the pow-ml CHANGELOG documents no skill-level mapping; the 1–5 mapping above is the app's.

## Blocked
- pow-ml model loader (`load_all`) for `AI_BACKEND=model` (contract #5).

## Contract requests
- #1–#4 done, implemented against v0.5.0.
- #5 open (model loader).
- #6 informational mappings.
