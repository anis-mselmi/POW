# pow v2 — STATUS

- **Current phase:** Phase 3 done (challenges, applications, saved, quiz banks, server-side timer and grading, events). Phase 4 (submissions, reviews, certificates) is next.
- **Branch:** `v2` (pushed). PR #1 `v2 → main` was merged by the project owner, so `main` contains the v2 workspace, Phase 1 and the Phase 0 plan. From now on work stays on `v2` and nothing is merged to `main` by this session.
- **pow-ml adopted tag: `v0.3.3`** (CI checks out this ref; `uv.lock` regenerated against it). Bump deliberately when a new tag is adopted.
- **pow-ml:** `anis-mselmi/pow-ml` exists. Read at this phase: `CHANGELOG.md` (v0.1.0 → v0.3.0), `README.md`, `STATUS.md`, `pow_ml/{schemas,interface,events}.py`. Added to the backend as an editable path dependency (`../../pow-ml`, core extras). Contract version in use: `v0.3.0` tag (working tree reports `0.3.1`, uncommitted on their side).
- **Contract status:** 6 open requests in `docs/CONTRACT_REQUESTS.md`. Blocking Phase 6 model path: #5 (no `ModelPredictor`/`load_all`). Blocking match impressions: #1 (no feature snapshot). Blocking draft scores: #2 (rubric mismatch: `problemSolving` vs `architecture`, 0–100 vs 0–10) and #4.

## What works (verified locally and in CI)
- **Backend** (`backend/`): 134 tests, 96.6% coverage on the domain apps (gate 85%), ruff, strict mypy (80 source files), no pending migrations.
  - `challenges`: marketplace (published only; search over title, summary, company, field and technologies; technology must contain every selected one; difficulty, category and compensation filters with the legacy rules; hiring-only and saved-only; sort newest, deadline, compensation, applicants), detail with the engineer's state, save, apply (open window, once per engineer, logs `applied`), and owner management (create as draft or publish, edit, publish, archive, restore to draft).
  - `quizzes`: 9 banks and 54 questions seeded from `web/src/data/quizzes.ts` (`manage.py seed_quizzes`, idempotent). Answers never leave the server. Attempts start on the server clock (480 s), resume while open, and are finalised as timed out after the deadline. Submission after the deadline is rejected with `time_expired`. Scoring is exact-set for multi-select, half-up rounding as in JavaScript, pass at 70, three attempts, and a pass moves the application to `qualified`.
  - `events`: validates every event against `pow_ml.events` before storing it. Phase 3 writes `applied`, `challenge_saved`, `challenge_viewed`, `quiz_answer` and `quiz_completed`.
  - `accounts`: `EngineerProfile` with `availability_hours_per_week` (contract request #3).
- **CI**: pins `pow-ml` to tag `v0.3.3` and runs `uv sync --locked`. Mypy and coverage now cover the new apps.

## Decisions taken in Phase 3 (please review)
- **Quiz difficulty is a placeholder.** The bank has no difficulty per question, and `quiz_answer` requires one. Questions get `single=2`, `multiple=3`, `code=4` (`quizzes/management/commands/seed_quizzes.py`). Real values need an owner decision.
- **Each answer needs `time_ms`.** The submit body must include it. The frontend has to send it in Phase 7, and no value is invented on the server.
- **No grace period** after the 480 s deadline.
- **`sort=match` is refused** (400) until the AI backend exists in Phase 6, rather than silently sorting by something else.
- **Not modelled yet:** vacancies, company suspension (`is_suspended`), the challenge reviewer, notifications, and recruitment stage changes. Their events are Phase 5.

## Frontend work this implies (Phase 7)
- The marketplace and detail pages use the API instead of `src/data/`.
- The quiz page sends `time_ms` per answer and reads its timer from `deadline_at`.
- The `x-pow-csrf` header is replaced by Django's CSRF token.

## Not verified / deferred
- Compose: the backend image and the Postgres and Redis containers ran earlier. The worker and beat containers, and the seed inside the container, have not been run yet.
- Rate limits, email, and CSP: Phase 8.
- `serve` extra of pow-ml (torch): not installed. Phase 6.
- GitHub and Figma evidence checks: Phase 4.
- Verification DNS lookups run synchronously inside the request. Consider Celery in Phase 5.

## main check (Vercel, report only, nothing changed on main)
- `origin/main` contains `api/[...path].ts` and `vercel.json` (`outputDirectory: web/dist`, `/api` function, SPA rewrite).
- A copy of `origin/main` installs with `npm ci` and builds with `npm run build` (exit 0, `web/dist` produced).
- Not verified: an actual Vercel deploy (needs your Vercel project) and the runtime behaviour of the `/api` function.

## Blocked
- `gh` CLI not installed on this machine. Opening new PRs from here needs `winget install --id GitHub.cli` then `gh auth login`.

## Open contract requests
- See `docs/CONTRACT_REQUESTS.md`: #1 feature snapshot, #2 rubric, #3 availability hours, #4 optional GitHub counts, #5 model loader, #6 informational mappings.
