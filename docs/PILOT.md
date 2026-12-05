# Pilot readiness

Goal of the pilot: real engineers and companies use POW end to end, so that (1) the product is tested with real people and (2) pow-ml gets the real, labelled data that Gate B needs before any trained model serves real users.

## Where things run

| Environment | Purpose | Data | AI |
|---|---|---|---|
| Local Docker (`docker compose up --build`) | development and demos | seeded demo set | synthetic demo models, "AI · demo" |
| Private Hugging Face Space (`deploy/hf-space/`) | show the product and the AI to invited people | seeded demo set, reset on every restart | synthetic demo models, "AI · demo" |
| **pow-prod** (Supabase, eu-central-1) | the pilot database | real users only; created clean on 2026-12-05 (migrations + 9 quiz banks, 0 users, RLS on all 45 tables) | rules until Gate B |
| pow-dev (Supabase) | synthetic scale runs for pow-ml | `seed_synthetic` | — |

**Blocking for the pilot:** pow-prod has no web host yet. The Space is a demo (shared demo data, resets, demo login) and must not receive pilot users. Before inviting anyone, the API and worker need an always-on host connected to pow-prod (Railway, as planned in the brief, or another container host) and Vercel's `/api` rewrite pointing at it.

## Checklist before inviting the first users

### Must have
- [ ] Always-on API + worker + Redis connected to pow-prod (`pow.settings.prod`), `TRUSTED_PROXY_COUNT` set for the host's proxies.
- [ ] Web on Vercel with `/api/*` rewritten to the API (same origin, so cookies and CSP stay strict).
- [ ] SMTP sender configured (`EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`). Without it password reset and email verification do not reach users; company verification is blocked on email verification.
- [ ] `TOKEN_ENCRYPTION_KEYS` generated and stored only in the host's secret store (needed before any OAuth connection).
- [ ] `ADMIN_EMAILS` set to the people who triage reports, flags and company verification.
- [ ] Private Storage bucket for verification documents (S3 keys are available; django-storages wiring is still open).
- [ ] Terms and a privacy notice covering what is stored (account, profile, quiz answers, submissions, evidence checks, events), why (matching, review, the AI model with human review), retention, and how to delete an account.

### Should have
- [ ] OAuth apps for GitHub (authorship check on pull requests) and Figma; LinkedIn is optional.
- [ ] Error monitoring and uptime checks on `/api/health/ready`.
- [ ] Daily database backup (Supabase free tier has none for point-in-time; export at least weekly).
- [ ] A short "how POW works" page for participants: scores are suggestions labelled AI or Rules; a reviewer decides.

## Who and how many

Gate B needs, from real (non-synthetic) users, read through `pow_ml_reader`:

| Model | Needed | Comes from |
|---|---|---|
| pow-rank | ≥ 300 labelled ranking outcomes | challenges shown in `/challenges`, and whether the engineer applied, passed the quiz, got accepted |
| pow-score | ≥ 200 graded submissions | reviewer rubric scores on submitted work |
| pow-skill | ≥ 1000 quiz answers | qualification quizzes |

A workable first pilot: 5–8 companies with 2–3 real, scoped challenges each and one reviewer each, and 40–60 engineers. Fifty engineers who each open matches a few times produce several hundred ranking outcomes; quiz answers arrive fastest (about 6 per attempt); graded submissions are the slowest and decide the pilot's length.

Admins follow progress on the AI data page (`GET /api/ai/data`, admin UI): live counts of real labelled outcomes against the Gate B targets. Synthetic and demo rows are excluded.

## Running the pilot

1. Onboard companies first: profile, verification documents, company verification review by an admin, then challenges.
2. Invite engineers; they verify their email, fill the profile (weekly hours matter for matching), and take quizzes.
3. Reviewers grade submissions. In production the AI draft panel shows no draft (the rules predictor gives none), so every grade is fully human; these grades are exactly the data pow-score needs.
4. Weekly: check `/api/ai/data`, open fraud flags and reports, and the audit log; collect feedback.
5. When a Gate B target is reached: extract a snapshot as `pow_ml_reader`, train in pow-ml on the real snapshot with the time-held-out evaluation, and publish only if the model beats rules. Then set `AI_BACKEND=model` and the model revision, optionally at a partial `AI_MODEL_TRAFFIC_PERCENT`.

## Data rules during the pilot

- Real users are never mixed with synthetic data: pow-prod holds no seeds besides quiz banks. If demo data is ever loaded there by mistake, `manage.py purge_synthetic` removes every `is_synthetic` row.
- No external AI APIs; nothing leaves the infrastructure for AI.
- No demographic fields are collected or used by any model.
- A model trained on synthetic data never serves pilot users (`AI_ALLOW_SYNTHETIC_MODELS` is forced off in production).
- Account deletion requests are handled by an admin until a self-service flow exists.

## Success criteria

- Companies publish and review without help from the team after onboarding.
- Engineers complete the apply → quiz → submit → review → certificate path.
- No security incident; no data from a real user appears in a synthetic export or vice versa.
- At least one Gate B target reached, with a time-held-out evaluation of the corresponding model against rules.
