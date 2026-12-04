# pow v2 — STATUS

- **Current phase:** Phase 6 done (AI integration on the rules path; model path falls back with a logged reason). Phase 7 (frontend migration) is next.
- **pow-ml tags checked:** v0.4.0 and v0.4.1 exist, but the contract is unchanged (see CONTRACT_REQUESTS). The CI pin stays at `v0.3.3` until the owner decides.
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

## Phase 6 — what works (264 backend tests, 96.6% coverage)
- **One predictor surface.** Only `ai/services.py` calls `PredictorProtocol`. Views and tasks call services. Adapters (`ai/adapters.py`) build `pow_ml.schemas` objects, so pydantic rejects bad inputs before they reach a predictor.
- **Model path and fallback.** `AI_BACKEND=model` tries `pow_ml.serving.load_all`. The pinned pow-ml has no such module, so the app logs an error, serves `RulesPredictor`, and reports `model_error` on `/api/ai/info`. Startup never fails. A loader that raises is contained the same way.
- **Routing.** A stable SHA-256 bucket per user with `AI_MODEL_TRAFFIC_PERCENT`. Shadow runs only when a model is loaded (`ai.tasks.shadow_rank`).
- **Skill levels** are refreshed after each quiz pass (`ai.tasks.refresh_skill_levels`, sent after commit). They are stored with their source and model version, and `/api/me/skills` labels them "measured by quiz".
- **Draft scores.** Prescoring is recorded as skipped (contract #4), so the reviewer draft is empty. The endpoint logs `draft_score_shown` with a null draft, which the contract allows.
- **Endpoints:** `/api/matches` (engineer; `409 availability_required` without hours), `/api/challenges/{id}/candidates` (company and recruiters only), `/api/submissions/{id}/draft` (reviewers), `/api/me/skills`, `/api/ai/info` (admin: backend, revisions, fallback rate and override rate over 30 days).
- **Labels.** Every ranked result carries `ai_label` (`AI` or `Rules`) and the note "Relevance, not a hiring prediction."
- **Demographic guard.** Adapter output is tested to contain no demographic keys, and `assert_no_demographics` refuses any such key.

## Phase 6 — decisions, gaps and assumptions
- **Assumption to confirm: skill levels.** The predictor returns 0–1 levels. The contract's skill level is 1–5, so I map `1 + 4 × level` (rounded, clamped) and send quiz-measured skills as `evidence: verified`. The pow-ml CHANGELOG documents no such mapping.
- **Assumption to confirm: difficulty.** Challenge and preferred difficulty map beginner..expert to 1..4, as documented in the pow-ml CHANGELOG. The per-question difficulty is the seed placeholder from Phase 3.
- **Blocked events:** `match_impression` needs a feature snapshot (contract #1); `evaluation_submitted` needs the app's rubric (contract #2). Neither is logged. Impressions are the main training signal for ranking, so this is the most important gap.
- **Self-declared skills** are not modelled yet, so `self_declared` is always empty.
- **Rate limits** on AI endpoints: Phase 8.
- **Shadow and retraining** need the model path, which needs pow-ml v0.4.x or later with a loader.

## Phase 5 — what works (212 backend tests, 89.6% coverage)
- **Recruitment** (`recruitment/`): pipeline entries per company and engineer (one each), with a history of every stage change. Stage rules are ported from the legacy store: no move to the same stage, hired only after an offer, offer only after interview, nothing moves out of hired. Recruiters and owners only; reviewers are refused. Talent-pool add (qualified or shortlisted). Invitations: future dates only, one pending per candidate, a qualified candidate is shortlisted first, no invitations for hired or rejected candidates. The engineer accepts (stage becomes interview) or declines (a note is kept). An `Offer` record is required before `hired`. This is a deliberate addition: the store had no offer record.
- **Automatic progress** from real events: a quiz pass on a recruitment challenge moves the candidate to `qualified`; an accepted submission moves them to `challenge-completed` (noting the interview recommendation). Automatic moves only go forward and never reach offer or hired.
- **Events logged**: `pipeline_stage_changed` on every stage change, and `hired` when a candidate is hired.
- **Notifications** (`notifications/`): stored per user, listed and marked read. Sent for applications, quiz pass and fail, submission received, awaiting review, review started, accepted and feedback, certificate issued, recruitment updates, shortlisting and interview invitations. Recipients follow the store's rules.
- **Moderation** (`moderation/`): `risk.py` ports `shared/challenge-risk.ts` (payment requests, misleading promises, unpaid workload, effort inconsistency, duplicate postings, shared evidence, reused evidence, identical explanations). Indicators are recorded for review and never block. Challenge-risk flags are recorded when a challenge is published. `scan_fraud` runs the batch rules and is idempotent.
- **Reports**: filed by any signed-in user; three distinct open reporters on one target raise a `repeated-complaints` flag (one reporter cannot). Disputes are reports against submissions.
- **Appeals**: only the subject of a flag can appeal, with at least 20 characters. A confirmed flag goes back to investigation.
- **Admin**: flag and report queues with status changes that require a note of 10+ characters on confirm or dismiss. Audit log listing. Django Admin registered for the new models.

## Phase 5 — decisions and gaps
- **Vacancies are not modelled yet.** The legacy `hiring-without-vacancy` rule therefore flags every hiring challenge (low risk). It will be correct once vacancies exist.
- **Company suspension** (`is_suspended`) is still not built.
- **Notifications are in-app only.** Email is Phase 8.
- **Rate limits on reports** (10 per 10 minutes in the legacy) are Phase 8.
- **Batch scan is a command**, not a scheduled job. Celery beat wiring is Phase 8/9.
- **Event payloads**: the recruitment events use the contract's existing types. No recruitment field is invented.

## Phase 4 — what works (192 backend tests, 96.3% coverage)
- **Submissions** (`submissions/`): workspace (milestones, resources, status history), draft save (URL formats as in `validation.ts`; locked outside draft and revision-requested), submit (full form, one evidence link, transitions enforced, application becomes `submitted`), and evidence checks.
- **Evidence checks**: GitHub PR and Figma ported from `server/src/verification`. Results are stored per submission with their statements. Shared-evidence flags are raised on the moderation log (`evidence-claimed-by-multiple-users` high, `evidence-reused-across-challenges` medium). Checks run on submit and on demand. HTTP goes to fixed API hosts only.
- **Reviews**: reviewer queue scoped by reviewer membership; start review; evaluate with six criteria, feedback of at least 10 characters, and decisions that set the application to `completed` or `not-selected`. Only a reviewer of the issuing company can act.
- **Certificates** (`certificates/`): issued only for accepted work, by a reviewer of the issuing company, once per submission. Public IDs `POW-YYYY-NNNN` from 0401, allocated under a Postgres advisory lock. Each certificate has an HMAC verification code. `GET /api/verify/{id}?code=` is public, and a changed field or a forged code fails. Revoked certificates do not verify. The owner gets the code and the `/verify/…` path. Company members see details without the code.
- **Events logged**: `submission_created`, `certificate_issued`. `evaluation_submitted` and `draft_score_shown` are blocked until pow-ml v0.4.0 (rubric mismatch, see below).

## Phase 4 — decisions and corrections
- **Rubric scale correction.** Contract request #2 said the app scores 0–100. The reviewer UI actually scores each criterion from 1 to 5, and the overall percent is the mean divided by 5. The app stores 1–5. **Owner to confirm the scale before pow-ml v0.4.0.** The criterion names follow the owner's decision (`problemSolving` in the app, `problem_solving` in the contract).
- **Draft score (AI)** is not produced yet; the `draft` field stays empty until Phase 6.
- **Connected accounts (OAuth) are not built.** Authorship therefore always reports "unverified" (GitHub) or "not connected" (Figma). The GitHub check uses the optional server token `GITHUB_TOKEN`. The connected-account branches are ported and tested with an injected fetch, but nothing calls them yet.
- **Disputes** are reports of type `dispute` (Phase 5), not a separate table.
- **Recruitment upsert on acceptance** (`challenge-completed`) belongs to Phase 5.
- **Certificate revocation** is not exposed by an endpoint yet. The status check exists.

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
