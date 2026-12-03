# Claude Code prompt — `pow` v2 (the app)

You are rebuilding **POW** — *Prove your skills. Solve real problems. Get hired.* — a skills-verified engineering recruitment platform: companies publish scoped, compensated challenges; engineers pass a qualification quiz, solve them and submit evidence (GitHub PR / Figma); company reviewers grade with a rubric; accepted work earns a verifiable certificate and feeds a recruitment pipeline.

The current repo works (Vite/React/TS frontend + Fastify API, core workflow stored in browser `localStorage`, Gemini for matching). The goal of v2 is a **production-grade, server-backed app designed around POW's own AI**, provided by the sibling repo `../pow-ml` (Python package `pow_ml`). **Remove every Gemini/external AI dependency.** The app talks to AI only through `pow_ml.interface.PredictorProtocol`.

Work on a new branch **`v2`**. Do not touch `main`.

> **How to start this session:** `mkdir -p ~/code && cd ~/code && claude` — then paste this whole prompt. Start it after the `pow-ml` session has finished its Step 0.

## Workspace
- **Your repo (read + write):** `~/code/pow` → `anis-mselmi/pow` (branch **`v2`**). Run all commands from inside it.
- **Sibling repo (READ ONLY):** `~/code/pow-ml` → `anis-mselmi/pow-ml`. Another Claude Code session works there at the same time. Never edit, commit or push in it.
- **Git:** work only on `v2`; push to `origin v2` after each completed phase; never push to `main`. After Phase 1 open a draft PR `v2 → main` with `gh pr create --draft`.

## Step 0 — Workspace setup (do this first, verify every step, stop with a clear error if one fails)
1. Check `git --version`, `gh --version`, `gh auth status`. If `gh` is missing or not logged in, stop and give me the exact fix command.
2. In `~/code`, clone what is missing (skip folders that are already valid git repos):
   - `~/code/pow` ← `https://github.com/anis-mselmi/pow`
   - `~/code/pow-ml` ← `https://github.com/anis-mselmi/pow-ml` (if the GitHub repo does not exist yet, stop and tell me to run the pow-ml session first)
3. In `~/code/pow`: make sure the working tree is clean, then create and switch to `v2` from `main` (or switch to it if it exists) and `git push -u origin v2`.
4. Create `~/code/pow/CLAUDE.md` (so future sessions reload these rules):
   ```
   # pow — Claude Code instructions
   - Your repo (read + write): ~/code/pow on branch v2. Sibling ~/code/pow-ml is READ ONLY (another session works there).
   - Coordinate only through: pow/STATUS.md, pow/docs/CONTRACT_REQUESTS.md, pow-ml/CHANGELOG.md, pow-ml/STATUS.md.
   - Every phase: start by reading ../pow-ml/CHANGELOG.md, ../pow-ml/README.md, ../pow-ml/STATUS.md; end with backend + frontend tests, type checks, lint, update STATUS.md, commit, push to origin v2. Never push to main.
   - AI only through pow_ml.interface.PredictorProtocol from backend/ai/services.py. Missing contract feature → docs/CONTRACT_REQUESTS.md, never a workaround.
   - No external AI APIs. The AI suggests, a human decides.
   - The full brief is in docs/V2_BRIEF.md.
   ```
5. Save this entire prompt as `~/code/pow/docs/V2_BRIEF.md`. Create `STATUS.md` ("Step 0 — setup done") and an empty `docs/CONTRACT_REQUESTS.md` with a short template (What / Why / Example payload / Status).
6. Commit `chore: v2 workspace setup` on `v2` and push.
7. Print a short summary (paths, branch, last commit), then start Phase 0.

---

## Two-repo context (identical in both prompts — read carefully)

**The product goal.** POW is one product built from two repos. Its promise: *every verified review makes the AI better.* Engineers get challenges ranked by POW's own models, reviewers get AI draft scores they confirm or correct, recruiters get ranked candidates, and every one of those human actions is logged as training data that retrains the models. Neither repo succeeds alone.

| | `pow` (app) | `pow-ml` (AI) |
|---|---|---|
| Owns | Users, workflow, UI, database schema, event **logging**, deployment | Schemas, `PredictorProtocol`, event **definitions**, features, labels, models, training, model releases |
| Never does | Compute features, train models, redefine schemas | Write to the app database, change app code, call external AI APIs |
| Produces for the other | `events` data (via `export_events` Parquet or read-only DB role) | Versioned package (`v0.x.y`) + versioned models on HF Hub |

**Source of truth.** `pow_ml/schemas.py`, `pow_ml/interface.py` and `pow_ml/events.py` are the contract. Only the `pow-ml` repo changes them.

**Handoff protocol.**
1. Any contract change in `pow-ml` → bump the version, describe it in `CHANGELOG.md` under "Contract changes" with migration notes, bump `FEATURE_SCHEMA_VERSION` if features change.
2. The `pow` session reads `../pow-ml/CHANGELOG.md` and `../pow-ml/README.md` **at the start of every phase** and adapts to the latest released contract.
3. If the `pow` session needs something the contract lacks (a new field, event type or method), it does **not** work around it. It writes the request to `docs/CONTRACT_REQUESTS.md` in `pow` (what, why, example payload), continues with what exists, and reports it at the end of the phase. The `pow-ml` session reads `../pow/docs/CONTRACT_REQUESTS.md` at the start of every phase and handles open requests.
4. Model releases never require app code changes — only `MODEL_REVISIONS` / `AI_BACKEND` env values.

**Shared status file.** Each repo keeps `STATUS.md` at its root, updated at the end of every phase: current phase, released version, what works, what is blocked, open contract requests. Each session reads the other repo's `STATUS.md` before starting a phase.

**Rule of thumb when unsure:** keep the product goal and the human-decides principle; prefer an honest "blocked, here is why" over a workaround that breaks the contract.

---

## Non-negotiable rules

1. **Preserve the product.** Read the existing code before changing anything: `README.md`, `docs/*.md`, `src/types/`, `src/store/`, `src/lib/` (quiz, workflow, matching, validation rules), `src/data/` (seed), `src/pages/`, `server/src/` (auth, verification, fraud, integrations, audit). Every business rule there must survive, including:
   - quiz: timed (8 min, auto-submit), 3-attempt rule, pass threshold, single/multi/code-reading questions;
   - submission lifecycle: Draft → Submitted → Under Review → Revision Requested → Accepted / Rejected;
   - certificate only for an **accepted** submission, approved by a reviewer **from the issuing company**;
   - recruitment: "Hired" only after an offer, never automatic;
   - company verification checks (DNS/MX, domain consistency, duplicates, impersonation, disposable email) and admin decision;
   - fraud indicators never suspend anyone automatically; human review + appeals; audit trail with secrets redacted.
2. **AI only via the interface.** Only `backend/ai/services.py` may call the predictor. Views, tasks and other apps call services. Django models convert to `pow_ml.schemas` via `to_ai_dict()`. No feature computation in the app.
3. **The AI suggests, a human decides.** Draft rubric scores are editable suggestions requiring explicit reviewer confirmation. No demographic data is ever sent to the predictor. Every score shown in the UI is labelled `AI` or `Rules`.
4. **Log events from day one** using `pow_ml.events` schemas — the events table is the training data.
5. **Never break the app on AI failure.** If `pow_ml` model loading fails, fall back to `RulesPredictor` and show `Rules`.
6. **Keep the frontend.** Reuse existing pages and shadcn/ui components; replace only the data layer.
7. Python: 3.12, type hints, `ruff` + `mypy` clean, **no inline comments**, short docstrings on public functions. TypeScript: strict, ESLint clean.
8. Work in phases. After each phase run backend tests, frontend tests, type checks and lint; commit with a clear message; print a short status. Stop and report rather than fake a passing state.

---

## Target stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + Vite + TypeScript + Tailwind + shadcn/ui (existing) + **TanStack Query** + React Router |
| API client | Generated from the backend OpenAPI with `openapi-typescript` + `openapi-fetch` (`npm run gen:api`) |
| Backend | **Django 5 + Django Ninja** (Pydantic schemas, OpenAPI at `/api/docs`) |
| Auth | Django auth, session cookies + CSRF, argon2 hashing; roles via Groups: `engineer`, `company`, `reviewer`, `recruiter`, `admin`; object-level permission helpers |
| DB | PostgreSQL 16 + **pgvector** (Supabase in prod, `pgvector/pgvector:pg16` in docker-compose for dev) via `DATABASE_URL` |
| Files | `django-storages` (S3-compatible → Supabase Storage in prod, local filesystem in dev); private files via signed URLs |
| Jobs | **Celery + Redis** (`celery beat` for schedules) |
| AI | `pow-ml` installed with `[serve]` extras — editable path `../pow-ml` in dev, git tag in prod |
| Admin | Django Admin for all models incl. Events, model versions, verification and moderation queues |
| Tests | pytest + pytest-django + factory_boy; Vitest + RTL; Playwright E2E |
| Dev | `docker-compose.yml` (postgres, redis, backend, worker, beat) + `npm run dev` for web; `Makefile` with common commands |
| Deploy | Frontend → Vercel (`web/`), backend + worker + beat + Redis → Railway (Dockerfile); `/api/*` reached via Vercel rewrite to the backend URL |

---

## Target structure

```
pow/
├─ web/                     existing frontend moved here (src/, index.html, vite config, tests)
├─ backend/
│  ├─ manage.py, pyproject.toml (uv), Dockerfile
│  ├─ pow/                  settings (base/dev/prod), urls, api.py (NinjaAPI), celery.py
│  ├─ accounts/             User, EngineerProfile, CompanyProfile, roles, sessions, OAuth links
│  ├─ companies/            Company, membership, verification requests, checks
│  ├─ challenges/           Challenge, Milestone, Application, SavedChallenge
│  ├─ quizzes/              QuizBank, Question (skill, difficulty, type), QuizAttempt, QuizAnswer
│  ├─ submissions/          Submission, Evidence, DraftScore, Evaluation, Dispute
│  ├─ certificates/         Certificate (+ HMAC-signed verification id), public verify endpoint
│  ├─ recruitment/          PipelineEntry, StageChange, Invitation, Offer
│  ├─ integrations/         GitHub/Figma/LinkedIn OAuth, PR & Figma evidence checks (encrypted tokens)
│  ├─ moderation/           Report, FraudFlag, Appeal, AuditLog
│  ├─ notifications/        Notification
│  ├─ events/               Event model (pow_ml.events envelope) + log helpers
│  └─ ai/
│     ├─ apps.py            build predictor at startup
│     ├─ runtime.py         predictor + rules singletons
│     ├─ services.py        rank_for_engineer, rank_candidates, prescore_submission, refresh_skill_levels
│     ├─ tasks.py           Celery tasks
│     ├─ routing.py         shadow mode + A/B group assignment
│     └─ api.py             /matches, /challenges/{id}/candidates, /submissions/{id}/draft, /me/skills, /ai/info
├─ e2e/                     Playwright
├─ docs/                    ARCHITECTURE.md, AI_INTEGRATION.md, DEPLOYMENT.md, SECURITY.md, FEATURE_STATUS.md
├─ docker-compose.yml, Makefile, README.md
```

---

## AI integration (exact behaviour)

Settings:
```
AI_BACKEND = env("AI_BACKEND", "rules")              # "rules" | "model"
MODEL_REVISIONS = env.json("MODEL_REVISIONS", {"embed": None, "skill": None, "rank": None, "score": None})
AI_SHADOW = env.bool("AI_SHADOW", False)
AI_MODEL_TRAFFIC_PERCENT = env.int("AI_MODEL_TRAFFIC_PERCENT", 100)
```

- `ai/apps.py` `ready()`: build `runtime.rules = RulesPredictor()`; if `AI_BACKEND == "model"`, build `ModelPredictor`, `load_all(MODEL_REVISIONS)`; on any exception log an error and use rules. Never crash startup. Skip loading during migrations/tests unless explicitly enabled.
- `routing.py`: stable assignment `int(sha256(user_id).hexdigest(), 16) % 100 < AI_MODEL_TRAFFIC_PERCENT` → model, else rules; when `AI_SHADOW` is on and the user is in the rules group, enqueue a Celery task that runs the model and logs a `match_impression` with `source="shadow"`.
- `services.py`:
  - `rank_for_engineer(user)` → open, published challenges → predictor.rank → log one `match_impression` per item (position, score, source, model_version, features if returned) → return.
  - `rank_candidates(challenge, user)` → only for the owning company / its recruiters / reviewers.
  - `prescore_submission(submission_id)` (Celery, triggered on submit) → evidence checks → predictor.score → `DraftScore` (+ `draft_score_shown` event when a reviewer opens it).
  - `refresh_skill_levels(engineer_id)` (Celery, after each quiz) → predictor.skill_levels → store on profile with source + version.
- `GET /api/ai/info` → `predictor.info()` + backend/revisions (admin only).

Events to log (use `pow_ml.events` payload models, validate before insert): every type defined there, at the moment the action happens, inside the same DB transaction as the action (or `transaction.on_commit`). Index `(type, created_at)`, `(actor_id)`, `(entity_id)`. Admin list view filterable by type and model_version. Management command `export_events --since` writing Parquet for `pow-ml`.

UI:
- Challenge cards and details: match ring + `AI`/`Rules` badge + 2–3 reasons + missing skills; copy says "relevance, not a hiring prediction".
- Reviewer evaluation page: "AI draft" panel pre-filling the rubric (clearly marked, editable), confidence shown, confirm checkbox required before submit; the evaluation stores draft, final and `overridden`.
- Engineer profile: skill levels "measured by quiz" vs self-declared.
- Recruiter talent pool: candidate ranking with the same labelling.
- Admin: AI status page (backend, revisions, fallback rate, override rate over last 30 days).

---

## Phases

### Phase 0 — Audit & plan
Read everything listed in rule 1. Write `docs/V2_PLAN.md`: domain model (entities, relations), every business rule found with its source file, endpoint list, page→endpoint mapping, event mapping, migration risks. Commit. Then continue.

### Phase 1 — Monorepo & backend skeleton
Move frontend to `web/` (keep it building and its tests green). Create Django project, settings split, Ninja API, health endpoint, docker-compose, Makefile, CI (`.github/workflows/ci.yml`: backend lint/type/test with a postgres+pgvector service, frontend lint/typecheck/test/build, E2E job). Add `pow-ml` dependency (editable `../pow-ml`; if missing, stop and say so).

### Phase 2 — Accounts, roles, companies
Models, auth endpoints (register, login, logout, me, CSRF), role guards, company membership, verification requests + checks ported from `server/src/verification`, admin. Tests for every permission rule.

### Phase 3 — Challenges & quizzes
Challenges (draft/preview/publish/archive/restore, milestones, filters/search/sort matching the current marketplace), applications, saved, quiz banks seeded from `src/data/quizzes.ts`, server-side timer and grading (client cannot submit answers after expiry), attempt limits. Log events.

### Phase 4 — Submissions, reviews, certificates
Workspace, milestones, submission with URL validation, evidence checks (GitHub PR, Figma) ported from `server/src/verification`, lifecycle transitions enforced server-side, rubric evaluation, revision cycle, disputes, certificates with HMAC-signed public verification at `/verify/:id` (works across browsers now), printable certificate with QR (keep existing component).

### Phase 5 — Recruitment, notifications, moderation
Pipeline with stage rules, invitations, offers, notifications for every workflow action, reports, fraud flags (port `shared/challenge-risk.ts` + `server/src/fraud`), appeals, audit log.

### Phase 6 — AI integration
Everything in "AI integration" above, with `AI_BACKEND=rules` by default. Tests: fallback when model loading fails, routing determinism, shadow logging, permission checks, events written with correct schema, no demographic fields in `to_ai_dict()` (test).

### Phase 7 — Frontend migration
Generate the API client. Replace the Zustand store data layer with TanStack Query hooks page by page (marketplace → challenge details → quiz → workspace/submission → reviewer → certificates → company → recruiter → admin → settings). Keep Zustand only for UI state. Delete demo role switcher from production builds; keep a **demo mode** = seeded database via `python manage.py seed_demo` (port `src/data/seed.ts` with the same people/companies/challenges) and a dev-only quick-login for seeded accounts. Remove all Gemini code and env vars.

### Phase 8 — E2E & hardening
Port the 24-step Playwright demo flow to run against docker-compose + `seed_demo`, plus a reload/cross-browser certificate verification check. Security: rate limits on auth and AI endpoints, secure cookies, CSP, upload size/type limits, encrypted OAuth tokens, password reset + email verification (console email backend in dev). Remove the old `server/` and `shared/` only after parity is proven by tests; note it in the changelog.

### Phase 9 — Deploy & docs
Dockerfile (backend), Railway config (web, worker, beat), Vercel config for `web/` with `/api` rewrite, `.env.example` files, `docs/DEPLOYMENT.md` (Supabase: enable pgvector, use pooler URL, storage bucket), `docs/AI_INTEGRATION.md` (how to switch `AI_BACKEND`, set `MODEL_REVISIONS`, shadow → A/B → promote → rollback, `export_events`), update `README.md` and `docs/FEATURE_STATUS.md` honestly.

---

## Definition of done
- All existing business rules enforced server-side and covered by tests.
- Backend coverage ≥ 85% on domain apps; frontend tests and the full Playwright flow green in CI.
- App fully functional with `AI_BACKEND=rules`; switching to `model` requires only env changes.
- Zero external AI APIs (CI `grep` check for `gemini`, `generativeai`, `openai`, `anthropic`).
- Final report: what was ported, what changed, known gaps, next steps.

Start with Step 0, then Phase 0. Do not write application code until `docs/V2_PLAN.md` is committed.
