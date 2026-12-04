# pow v2 — STATUS

## Current state
- **Phase:** 6 done (AI integration). Phase 7 (frontend migration) in progress on branch `phase7` (draft PR to `main`), one commit per page.
  - Foundation done: typed API client (`web/src/api`), CSRF, query provider, `unwrap()` errors, `make openapi` + CI drift checks.
  - Identity is the API session: `/api/auth/me`, password login, and the dev-only quick login (`/api/auth/demo-accounts`, `/api/auth/demo-login`, `DEMO_LOGIN`, on in `pow.settings.dev`, forced off in `prod`). Pages not migrated yet follow the session through the store user with the same email.
  - Demo mode = seeded database: `manage.py seed_demo` writes the old browser seed (`synthetic/fixtures/demo.json`, exported once from `web/src/data`) through the models. Demo accounts are `is_synthetic=true` and `is_demo=true`; deadlines move so the fixture's reference day (2026-10-20) is today; weekly hours are set by availability (20/15/25/0), which the fixture did not have. `purge_synthetic` removes demo rows too; run `seed_demo` again after a reseed.
  - Playwright runs against Django (`pow_e2e` database, `seed_demo` on every run) behind the Vite proxy; CI e2e job runs the API.
  - Pages migrated:
    1. **Marketplace** (`/challenges`): `GET /api/challenges` (server-side search, filters, sort), saved ids and save/unsave, `GET /api/matches` for engineers (match ring, AI/Rules label, reasons, missing skills, the relevance note; sort by match on the client). A 409 `availability_required` shows a link to add weekly hours. Cards show the real verification badge only for non-synthetic verified companies (`company.synthetic`, `company.verified` on the card API). E2E: `e2e/marketplace.spec.ts`. The legacy store flow now opens the company's new challenge by URL, since that challenge still lives in the browser store.
    2. **Challenge details** (`/challenges/:id`): `GET /api/challenges/{id}` with `my_state` (stage, application status, best quiz score, attempts left, retake reason) and `can_edit`. Apply posts the motivation and the `session_id` of the `/matches` list that showed the challenge (cache only; the details page never calls `/api/matches`, which would log impressions for the whole list). Reports go to `POST /api/fraud/reports`. Removed because the API has no data for them: linked vacancy, named reviewer, company "about" (back with the company step). E2E: apply in `marketplace.spec.ts`. The store-backed demo flow now starts from Mei Lin's seeded submission (review → certificate → recruiter → engineer).
    3. **Quiz and results** (`/quiz/:id`, `/quiz/:id/results`): typed `GET /api/challenges/{id}/quiz` (no answers), start or resume on the server clock, `deadline_at` drives the timer, answers auto-submit 2 s before the deadline, every answer is sent with its `time_ms` (time on the question). New: `GET /api/challenges/{id}/quiz/attempts` (own attempts) and `GET /api/quiz-attempts/{id}/review`. **Decision:** the review shows the engineer's own answers marked right or wrong, but correct options and explanations only once the quiz is final for them (passed or no attempts left), so a retake cannot reuse them. The old app showed them after every attempt. E2E: `engineer-journey.spec.ts` (match → apply → fail → retake → pass), using the backend quiz fixture for the correct answers.
    4. **Workspace and submission** (`/workspace/:id`, `/workspace/:id/submit`): `GET .../workspace` now also returns the engineer's own evaluations (reviewer, rubric, feedback, decision) and `certificate_id`. Milestones, draft, submit and evidence re-check go to the API; evidence checks run on the server at submit. Disputes post to the moderation API. **Fix:** two schemas were both named `EvidenceOut`, so the OpenAPI document had one component and the client typed submission evidence as company documents; the submissions one is now `EvidenceCheckOut`, and `tests/test_openapi_names.py` fails on any future name clash. E2E: the engineer journey continues to milestones and submission.
    5. **Reviewer** (`/reviewer`, `/reviewer/submissions/:id`): queue items carry `updated_at`, `has_certificate` and `best_quiz_score`; the review detail adds the engineer headline, milestones, history, quiz attempts, certificate state and `can_issue_certificate`. **AI draft panel:** shows `GET /api/submissions/{id}/draft` with its AI/Rules label; with the rules backend it says there is no draft. A model draft (0–100) can be copied into the rubric as 1–5 steps (÷ 20), stays editable, and the decision then needs an explicit "I checked every score myself" confirmation. E2E: the engineer journey continues with Rafael's review, acceptance and certificate approval. The store-backed spec now covers only certificate viewing and recruitment on seeded data.
    - **Fix (found by the e2e job):** Celery `send_task` blocked a request when the broker was unreachable (quiz submission hung in CI without Redis). `core.tasks.enqueue` publishes after commit without retry and logs broker errors; the e2e job now also runs Redis.
    6. **Certificates** (`/certificates`, `/certificates/:id`, `/verify/:id`): my certificates and the viewer read the API (`engineer_name`, `synthetic` added). The verification page checks the HMAC code on the server (`/api/verify/{id}?code=`): the holder's link carries the code; a missing or wrong code says so; a valid record from seeded data shows a "demo record" notice. The certificate document no longer claims a prototype; it marks demo records. E2E: the engineer journey ends with viewing the new certificate, verifying it, and a forged code failing.
    - **Fix (found by e2e):** `seed_demo` could not reset once demo work produced a certificate (protected foreign keys). `synthetic.purge.delete_users` now deletes any user set in a safe order (certificates, evaluations, invitations, offers, pipeline, challenges, verification records, companies, users); `purge_synthetic` and `seed_demo` both use it.
    7. **Company, part 1** (`/company`, `/company/challenges`, `/company/challenges/new`, `/:id/edit`): new `GET /api/company/overview` (KPIs, funnel, applicants per challenge, recent activity, computed on the server) and `GET /api/quizzes` (banks for the form); own challenges carry field, difficulty, technologies and submission counts (one query, no per-row counts). The form creates or updates with the `publish` flag; risk indicators come from `POST /api/fraud/challenge-check` (debounced). Removed: linked vacancy and the open-vacancies KPI (vacancies are not modelled). "Restore" is labelled "Restore to drafts", which is what the API does. E2E: `company.spec.ts` (publish → an engineer finds it → archive).
    8. **Company, part 2** (`/company/verification`, `/companies/:id`): the verification page talks to the Django API (typed client, multipart upload with the CSRF token, snake_case fields); it no longer needs the old live mode. Company evidence now returns `request_id`, so only unsubmitted documents count as pending. New public profile fields on `Company` (`industry`, `size_label`, `description`, `founded_year`, filled by `seed_demo`) with `PUT /api/company/about`, editable at any status (legal details stay locked during review). New `GET /api/companies/{id}`: public profile with open challenges; the details page links to it. Removed: vacancies and the certificate count from the profile. E2E: the company edits its profile, an engineer sees it.
    9. **Recruiter and engineer recruitment** (`/recruiter`, `/recruiter/pipeline`, `/recruitment`): pipeline entries carry the challenge title, headline and a `recommended` flag (a reviewer of that company recommended an interview); the list is prefetched (no per-entry queries). Candidate detail adds accepted contributions and passed quizzes; **written feedback is shown only for the recruiting company's own challenges**. New: `GET /api/recruiter/talent` (accepted work, not in the pipeline), `GET /api/recruiter/companies`, history on `GET /api/me/recruitment`, and a "Record offer" action (hiring still needs an offer). The ranked panel shows a challenge's applicants from `/candidates` with AI/Rules label, reasons, missing skills and the relevance note.
    - **seed_demo now ports the demo's activity** (`synthetic/demo_activity.py`): applications, quiz results, submissions with history, evaluations, certificates (real HMAC codes), pipeline with stage history and invitations. Reviewers without an account in the fixture become demo users.
    - E2E: all six specs run on the API; the store-backed spec is gone (`recruitment.spec.ts` replaces it).
  - Next: admin (incl. AI-data counters and AI status).
- **Branch:** `main` is v2 (merged 2026-12-04, merge commit, no conflicts). v1 is archived as tag `v1-final` and branch `v1-archive`, not maintained. The `v2` branch is deleted. CI runs on `main` (green on `cd54fb6`: backend, web, e2e, no-external-AI). Vercel production (`pow-platform`) builds from `main`: READY on `cd54fb6`. Until the backend is deployed (Phase 9), production pages cannot reach the API.
- **Sessions:** one Claude Code session now works on both repos (see `CLAUDE.md`).
- **CI access:** `anis-mselmi/pow-ml` must stay public for the GitHub Actions checkout (it was made private once and every run failed). Confirmed green on `12158c6` and `ff60346` after making it public again.
- **pow-ml pin:** `v0.7.1` (extractor reads the Django table names; contract request #7 closed). Was `v0.7.0`. CI checks out this tag, and `backend/uv.lock` is regenerated against it with `--locked`. Bump it deliberately when a new tag is adopted.
- **Contract:** requests #1–#5 are done (see `docs/CONTRACT_REQUESTS.md`). #5 uses pow-ml v0.6.0's `pow_ml.serve.load_all`. Every model component is still disabled on today's artifacts, so the app serves rules with logged reasons.
- **Verification (backend):** 296 tests, 96.1% coverage (gate 85%), ruff, strict mypy (153 files), no pending migrations. `synthetic` was missing from mypy, pytest `testpaths` and coverage; it is now checked in CI.
- **Synthetic dataset:** `seed_synthetic` and `purge_synthetic` are in place (see below). Dev and demo only.

## Synthetic dataset (dev and demo only)
- **What:** `manage.py seed_synthetic` (defaults: 2000 engineers, 150 companies, 600 challenges, 6 months, `--seed 0`) generates pilot-like data through the real services, quiz grading, certificate codes, rules predictor and `build_event` validation. Hidden skills, preferences and reviewer bias sit in `synthetic.HiddenProfile`, which the app never reads. Every user and event is `is_synthetic=true`. The whole run is one transaction.
- **Purge:** `manage.py purge_synthetic --confirm` removes synthetic users, companies, challenges and their rows (dependency order). It takes about 6 s at full scale.
- **Export:** `export_events` excludes synthetic rows unless `--include-synthetic`.
- **Determinism:** two runs with the same seed produce identical reports (tested at small scale in `synthetic/tests`).
- **Counts (full default run, local Postgres 16):** 2450 users, 2000 engineer profiles, 150 companies, 600 challenges, 13,779 applications, 60,000 quiz answers, 10,000 quiz attempts, 100,000 match impressions, 1,264 submissions with evidence checks and evaluations, 300 certificates, 267 pipeline entries, 100 hires. 186,974 events.
- **Size:** 168.7 MB on local Postgres (free-tier limit 500 MB, stop line 350 MB). The Supabase estimate is taken from this measurement, not run there.
- **Deviations from the requested targets:**
  - Submissions 1,264, not 2,000. The skill prior puts most engineers below the 70% quiz pass mark, so fewer reach a submission. Raising it changes the modelling assumption, so it is left as an owner decision.
  - Pipeline entries 267, not 600, for the same reason.
  - Quiz attempts 10,000 (5 per engineer), not 4,000. With 54 questions, about six answers per attempt, so 60,000 answers needs this many attempts.
  - Applications 13,779, above the 8,000 target, because engineers apply to matched challenges.
- **Real-outcome counters:** `/api/ai/data` shows 0 shown, 0 applied, 0 passed, 0 accepted, 0 ranking outcomes, 0 quiz answers and 0 graded submissions from real users. Synthetic rows are excluded.
- **Not done:** the request to publish or present this database as real. Synthetic outcomes must not be used as real Gate B evidence or published as real. This is raised with the owner.

## Measurements (local, Django test client, Windows, not production)
- Marketplace list, 356 published challenges: p95 139 ms, median 96 ms (n=200). Before the fix: p95 about 2.9 s, with 359 queries per request. Now 3 queries. Fix: one annotated applicant count (`sorted_queryset`), and `card()` uses it.
- `/api/matches`, 356 published challenges (the rank step caps at 200): p95 180 ms, median 115 ms (n=60). Before the fix: 414 queries. Now 15. Fix: impressions are built with `build_event` and written in one `bulk_create`, not one `log_event` per item.
- `export_events` with synthetic included, 197,774 rows: about 8 s end to end.
- Note: the catalogue holds 356 published challenges, not 600. Generated challenges with past deadlines are archived.

## Supabase (`pow-dev`)
- **Done:** all migrations applied (`makemigrations --check` clean). `check --deploy` passes with production settings, except the HSTS preload warning (left off on purpose). The dev settings module still warns, as expected.
- **Done:** RLS enabled on all 42 public tables, no policies. The anon key (legacy and publishable) gets `[]` from every populated table, so RLS hides the data.
- **Done:** role `pow_ml_reader` (LOGIN, no superuser or create rights). It has USAGE on `public` and SELECT on the six tables it needs, plus one select policy per table. INSERT, UPDATE and DELETE are denied.
- **Done:** `seed_quizzes` (9 banks, 54 questions) and `seed_synthetic` (defaults, `--seed 0`, all rows `is_synthetic=true`, about 71 minutes). Row counts match the local clean run: 2,450 users, 2,000 engineer profiles, 150 companies, 600 challenges, 13,779 applications, 60,000 quiz answers, 10,000 quiz attempts, 186,974 events, 1,264 submissions, 300 certificates, 267 pipeline entries, 100 hires.
- **Reseeded with session ids (pow-ml v0.7.0):** the synthetic data was purged and regenerated. All 100,000 impressions carry a `session_id` (2,000 distinct, one per engineer list) and `surface=engineer_matches`. Counts moved slightly (events 186,851, applications 13,811) because the session draws shift the seeded generator.
- **Size:** 156.5 MB, under the 350 MB stop line and the 500 MB free-tier limit.
- **Reseeded with realistic sessions (2026-12-04, A2):** each synthetic engineer opens 5–20 `/matches` sessions over the 6 months (mean 12.5), each with 10–20 impressions (mean 15.0); applications come from impressions, are stamped after the session opened and store `source_session_id`. Counts on `pow-dev`: 376,006 impressions in 25,041 sessions, 10,251 applications (all linked to a session), 459,545 events, 60,000 quiz answers, 10,000 attempts, 1,313 submissions and evaluations, 300 certificates, 262 pipeline entries, 100 hires. All synthetic; real users and real events: 0. Run time about 78 min.
- **Size after A2:** 313 MB on `pow-dev` (`pg_database_size`), under the 350 MB stop line. Local Postgres after `VACUUM FULL`: 251 MB. Headroom is now small: more synthetic volume needs the stop line raised or fewer sessions.
- **Real-outcome counters** on `pow-dev`: 0 shown, 0 applied, 0 passed, 0 accepted, 0 ranking outcomes, 0 quiz answers, 0 graded submissions. Real users and real events: 0.
- **Not done:**
  - `seed_demo` is not run on `pow-dev` (dev/e2e databases only).
  - Private bucket `pow-private`, the signed-URL test, and django-storages are blocked. The Storage S3 keys were not in `backend/.env`, and django-storages is not installed.
- **Extractor tables (closed, #7):** pow-ml v0.7.1 reads `events_event`, `accounts_engineerprofile`, `challenges_challenge`, `challenges_application`, `submissions_submission`, `quizzes_quizanswer` by default, the six tables granted to `pow_ml_reader`.
- Free tier pauses after about a week idle.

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
- pow-dev Storage bucket (`pow-private`) and the signed-URL test: S3 keys are not in `backend/.env`.

## Contract requests
- #1–#4 done, implemented against v0.5.0.
- #5 done, implemented against v0.6.0.
- #6 informational mappings.
- #7 done, pow-ml v0.7.1 (extractor table names).
