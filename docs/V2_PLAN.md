# POW v2 — Phase 0 audit & plan

Status: Phase 0 output. No application code is written yet (per the brief).

## 0. Inputs and limits of this audit

- Read: `README.md`, `docs/*.md` (index only), `src/types/index.ts`, `src/store/app-store.ts`, `src/lib/{workflow,quiz,validation,matching,filters,profile}.ts`, `src/data/{quizzes,challenges,companies,people}.ts` (counts), `src/App.tsx` (routes), `server/src/**` (auth, verification, admin/fraud, integrations, AI matching, DB migrations, audit, crypto), `shared/challenge-risk.ts`.
- **Not available:** `../pow-ml/CHANGELOG.md`, `README.md`, `STATUS.md`, and `pow_ml/{schemas,interface,events}.py`. The repo `anis-mselmi/pow-ml` does not exist on GitHub yet. Everything in §5 (event mapping) and §4 (AI endpoints) is **provisional** until the contract is readable. Nothing here assumes contract field names.
- Not yet read in depth: `server/src/integrations/{providers,sync,routes}.ts`, `server/src/verification/{github-pr,figma-file}.ts` beyond their rule statements, `src/pages/**` beyond routing, `e2e/*.spec.ts`, `docs/COMPANY_VERIFICATION.md`, `docs/SECURITY.md`. These are scheduled in the Phase 2/4/5 reads.

## 1. What the app is today (the important finding)

The repo has **two halves that do not overlap**:

| Area | Demo (browser, `localStorage` key `pow-app`, store version 2) | Live (Fastify API, `server/`) |
|---|---|---|
| Accounts | demo logins + local register (no password) | real register/login, scrypt hashes, session cookie |
| Challenges, applications, saved | store | **none** |
| Quiz banks, attempts, grading, timer | store + client timer | **none** (timer is client-only; `timedOut` is client-supplied) |
| Submissions, draft/submit, milestones | store | **none** |
| Reviews / evaluations / certificates | store | **none** |
| Recruitment pipeline, invitations, stages | store | **none** |
| Notifications | store | **none** |
| Integrations (GitHub/Figma/LinkedIn links) | store (format-only, "sample metadata") | OAuth + token encryption + sync |
| Evidence checks (GitHub PR, Figma) | client-side flow + server endpoints | `server/src/verification/*` |
| Company verification (checks, documents, admin decision) | store flags only | full workflow + Admin queue |
| Fraud indicators, reports, appeals, audit log | store + `shared/challenge-risk.ts` | full (`server/src/admin`, `server/src/fraud`) |
| AI matching | deterministic `src/lib/matching.ts` (prototype) | Gemini embeddings (`server/src/ai/*`) — **must be removed** |

**Consequence:** "porting" the core workflow means building new server domain code for challenges, quizzes, submissions, reviews, certificates, recruitment and notifications from the store logic, not translating existing server code. The server's current code is a good reference for auth, verification, fraud and audit.

## 2. Domain model (target)

Entities and key relations (target Django apps in brackets).

- **User** [accounts] — email (unique, case-insensitive), name, password (argon2), role via Groups. Roles today: store has `engineer, company, reviewer, recruiter, admin`; server has `engineer, company, admin`. **Gap:** reviewer and recruiter do not exist in the server. v2 uses Groups for all five.
- **EngineerProfile** [accounts] 1–1 User — headline, specialization (`EngineeringField`), university, educationLevel, skills (name + proficiency), bio, location, links (github/gitlab/figma/linkedin/portfolio), availability, interests, preferredDifficulty. Also `skill_levels` (AI, Phase 6) with `source` = `quiz` | `self`.
- **CompanyProfile / Company** [companies] — owner user (1 company per owner today), legal name, country, registration number, website/domain, email domain, address, representative, verification status (`UNVERIFIED | PENDING_REVIEW | VERIFIED | REJECTED | MORE_INFORMATION_REQUIRED`). Store also has a display `verification: verified|pending|unverified|suspended` — **to be reconciled** (see §9).
- **CompanyMembership** [companies] — User ↔ Company with role (company admin, reviewer, recruiter). Store links via `companyId` on User.
- **Vacancy** [companies] — title, location, employment type, salary range, open flag.
- **Challenge** [challenges] — company, title, summary, description, field, category (`hiring | paid | open-source`), difficulty, technologies, estimatedHours, maxEffortHours, compensation (type, amount, currency EUR/USD/TND), deadline, quiz (FK), requirements, evaluationCriteria, submissionInstructions, milestones, referenceRepo/Figma, vacancy (optional), recruitmentOpportunity, status (`draft | published | archived`), reviewer (FK to a company reviewer).
- **Milestone** — the store keeps milestones as strings on the challenge; `milestonesDone` is a list on the submission. v2: `Milestone` rows + `SubmissionMilestone` (or an array with validation). Keep ordering.
- **Application** [challenges] — challenge, engineer, status (`applied | qualified | submitted | completed | not-selected | withdrawn`), motivation.
- **SavedChallenge** [challenges] — user, challenge.
- **QuizBank** [quizzes] — 9 banks from `src/data/quizzes.ts` (Java, Spring Boot, Python, React, TypeScript, SQL, Git, Machine Learning, UX & Design), each with `timeLimitSec = 480`, `passingScore = 70`, `maxAttempts = 3`. 54 questions total: 30 single, 10 multiple, 14 code-reading.
- **Question** [quizzes] — bank, type (`single | multiple | code`), prompt, code (optional), options (ids `a…`), correct option ids, explanation. **Correct answers must never be sent to the client before submit.** Store currently ships them with the bundle.
- **QuizAttempt** [quizzes] — engineer, challenge, quiz, answers, score (0–100 rounded), correctCount, total, passed, timedOut, startedAt, completedAt. Server must own `startedAt` and `deadline`.
- **QuizAnswer** [quizzes] — attempt, question, selected options.
- **Submission** [submissions] — challenge, engineer, status (`draft | submitted | under-review | revision-requested | accepted | rejected`), prUrl, repoUrl, figmaUrl, explanation, supportingLinks, milestonesDone, status history, evidence checks, timestamps.
- **Evidence** [submissions] — submission, kind (`github-pr | figma-file`), URL, check result (JSON), authorship statements.
- **DraftScore** [submissions] — AI draft per rubric key, confidence, model version, source `AI` (Phase 6).
- **Evaluation** [submissions] — submission, reviewer, scores (6 rubric keys, 0–100), feedback (≥10 chars), decision (`accepted | revision-requested | rejected`), recommendInterview, draft (JSON), final (JSON), overridden (bool), createdAt.
- **Dispute** [moderation] — in the app a dispute is a `Report` with type `dispute` raised from the workspace (`WorkspacePage.tsx` → `ReportDialog` → store `createReport`), targeting the submission. v2 models it as a Report with `target_type = submission`, not a separate table.
- **Certificate** [certificates] — submission (unique), engineer, company, challenge, challengeTitle, summary, technologies, reviewer, overallScore, issuedAt, status (`valid | revoked`), public ID `POW-YYYY-NNNN` (display), plus HMAC signature of the verification payload.
- **PipelineEntry** [recruitment] — engineer, company, challenge (opt), vacancy (opt), stage (`qualified | challenge-completed | shortlisted | interview | offer | hired | rejected`), notes.
- **StageChange** [recruitment] — pipeline entry, from, to, by, note, at (the store's `history`).
- **Invitation** [recruitment] — pipeline entry, scheduledAt, format (`video | onsite | phone`), message, recruiter, status (`pending | accepted | declined`), respondedAt.
- **Offer** [recruitment] — **new.** The brief requires "Hired only after an offer". The store only has stage `offer`, reachable from `interview`, with no offer record. v2 adds an Offer row (created by a recruiter) before `hired` is allowed.
- **Notification** [notifications] — user, kind (`application | quiz | unlock | submission | feedback | accepted | certificate | interview | recruitment | moderation | system`), title, body, link, read.
- **Report** [moderation] — reporter, target type, target id, reason, details, status (`open | investigating | resolved | dismissed`), resolution note. (Server already has `fraud_reports`.)
- **FraudFlag** [moderation] — existing server table; reuse (`subject_type`, `rule`, `risk`, `status`, appeal fields).
- **Appeal** [moderation] — today a column pair on the flag (`appeal_text`, `appealed_at`). Keep, or split into a table in Phase 5.
- **AuditLog** [moderation] — existing server table, scrubber for secrets. Keep.
- **Event** [events] — `pow_ml.events` envelope (type, actor, entity, model_version, payload, created_at). Shape pending the contract.
- **ConnectedAccount / OAuthToken / EvidenceCheckRecord / EngineerSkillEvidence** [integrations] — existing server tables.
- **ModelRevision / Prediction** [ai] — Phase 6; keep `model_version` on every AI output.

## 3. Business rules (with sources)

Each rule is a requirement for v2. "Server" means it must be enforced in the API, not only in the UI.

### 3.1 Quiz (src/lib/quiz.ts, src/data/quizzes.ts, src/store/app-store.ts `submitQuizAttempt`, src/pages/quiz/QuizPage.tsx)
- Q1. Passing score: `score = round(correct / total × 100)`, `passed = score ≥ passingScore` (70). Multi-select is correct only when the selected set equals the correct set exactly.
- Q2. Attempts: max 3 per quiz per engineer per challenge (`maxAttempts`). Once passed, no more attempts. No attempt allowed unless an application exists.
- Q3. Timer: 8 minutes (480 s). On expiry the answers are auto-submitted with `timedOut = true` (client). **v2 (Server):** the server records `startedAt`, sets `deadline = startedAt + 480 s` (+ grace), rejects answers after the deadline, and grades only server-held state.
- Q4. Passing an attempt sets application → `qualified`, unlocks the workspace and creates/advances a recruitment entry (only if the challenge is `recruitmentOpportunity`).
- Q5. Failing notifies the engineer with attempts left.

### 3.2 Application and workspace (store `applyToChallenge`, `toggleMilestone`, `saveSubmissionDraft`; lib/workflow.ts)
- A1. Apply only when challenge is `published` and deadline is in the future. One application per engineer per challenge.
- A2. Engineer stage derived from application + attempts + submission (`getEngineerChallengeState`): `not-applied → applied → quiz-failed | locked-out | qualified → in-progress → submitted → revision-requested | accepted | rejected`.
- A3. Workspace (`canEnterWorkspace`) only after a pass.
- A4. Draft saving is locked unless the submission is `draft` or `revision-requested`.

### 3.3 Submission lifecycle (lib/workflow.ts `SUBMISSION_TRANSITIONS`, store `submitSolution`/`startReview`/`evaluateSubmission`)
- S1. Transitions: `draft→submitted`; `submitted→under-review`; `under-review→revision-requested | accepted | rejected`; `revision-requested→submitted`. `accepted` and `rejected` are terminal.
- S2. Engineer may only move `→ submitted`. Reviewer may move `→ under-review | revision-requested | accepted | rejected`. Enforced server-side in v2 (the store checks it client-side).
- S3. Submission needs a passed quiz first.
- S4. Submission form (`src/lib/validation.ts` `submissionSchema`): at least one evidence link (PR, repo or Figma); explanation 40–4000 chars; supporting links must be valid URLs (one per line); PR must match `github.com/{owner}/{repo}/pull/{n}`; repo accepts GitHub/GitLab/Bitbucket; Figma must be `figma.com`.
- S5. Evaluation: if the submission is still `submitted`, it is first moved to `under-review`. Feedback ≥ 10 chars. Decisions other than `revision-requested` set the application to `completed` (accepted) or `not-selected` (rejected).
- S6. Notifications on submit (engineer, reviewers, company owner), on review start, on each decision.

### 3.4 Reviews and rubric (types `RubricKey`, `Evaluation`; pages/reviewer)
- R1. Six rubric criteria: correctness, codeQuality, problemSolving, testing, documentation, communication (0–100 each). Overall = average.
- R2. Only a **reviewer of the issuing company** can review (`reviewerFor`: role `reviewer` AND same `companyId` as the challenge).
- R3. A reviewer must confirm the decision (UI checkbox). Server enforces the decision transition, not only the UI.
- R4. AI draft scores (new, Phase 6): editable suggestions; `final` is what the reviewer submits; `overridden` is derived (final ≠ draft). Confirmation required.

### 3.5 Certificates (lib/workflow.ts `canIssueCertificate`, `nextCertificateId`; store `approveCertificate`)
- C1. Only a `reviewer` of the issuing company can approve.
- C2. Submission must be `accepted`.
- C3. One certificate per submission.
- C4. ID format `POW-YYYY-NNNN` (sequence starts at 0401 in the store). v2 keeps the display ID and adds an HMAC-signed verification token so `/verify/:id` works across browsers and servers.
- C5. Summary = first sentence of the explanation, ≤ 240 chars. Overall score = average rubric of the accepted evaluation.
- C6. Certificates can be `valid | revoked`. Revocation is **not** implemented in the store; v2 adds it only if in scope (open question §9).

### 3.6 Recruitment (lib/workflow.ts recruitment functions; store `addToPipeline`, `shortlistCandidate`, `inviteToInterview`, `respondToInvitation`, `moveRecruitmentStage`)
- P1. Stage order: `qualified < challenge-completed < shortlisted < interview < offer < hired`; `rejected` is separate.
- P2. System events (`autoAdvance`) only move forward and never into `offer` or `hired`. A rejected candidate stays rejected.
- P3. `hired` requires the previous stage to be `offer`. `offer` requires the stage rank ≥ `interview`. `hired` candidates cannot move. Same stage is refused.
- P4. Invitation: not for `hired` or `rejected`; one pending invitation per candidate; `scheduledAt` must be in the future; a `qualified` or `challenge-completed` candidate is shortlisted automatically.
- P5. Engineer accepts → stage `interview`; declines → note only. Company gets a notification either way.
- P6. Recruitment is only for the owning company's recruiters and company users (`recruiterRecord`).
- P7. **"Hired only after an offer, never automatic."** Confirmed in code as a forward-only rule. Offer record is new in v2 (see §2).

### 3.7 Company and verification (server `verification/*`, `admin/routes.ts`, `company-checks.ts`, `domains.ts`)
- V1. Company profile is editable only in `UNVERIFIED | MORE_INFORMATION_REQUIRED | REJECTED`. Locked while `PENDING_REVIEW` or `VERIFIED`.
- V2. Documents: max 8 per company; PDF/PNG/JPEG only, checked by file content (magic bytes); max size `MAX_UPLOAD_MB`; SHA-256 stored; duplicate bytes across companies raise `document-reused-by-another-company` (high).
- V3. Submit verification: needs at least one document; runs the automated checks (below); moves company to `PENDING_REVIEW`; failed checks create fraud flags (mapping: duplicates→`duplicate-company-registration`/high, impersonation→`company-impersonation-indicator`/high, email_reputation→`suspicious-email-domain`/medium, domain_consistency→`inconsistent-business-information`/low).
- V4. Automated checks (none verifies a company by itself): website format/HTTPS, website ↔ email domain match, representative uses company email, disposable/free-mail email reputation, MX lookup, website DNS A record, duplicate registrations (same name+country, domain, or registration number), look-alike of a verified company (similarity ≥ 0.85 with different domain), document count, business registry (**not performed** — manual).
- V5. Admin decision: cannot review their own company; must be `PENDING_REVIEW`; `VERIFIED` needs ≥1 document; if any check failed, admin must acknowledge with a note ≥ 10 chars; non-verified decisions need a note ≥ 10 chars; every decision goes to the audit log and `admin_reviews`.
- V6. Document downloads: only the company owner and admins; each view audited; served as attachment with `nosniff`, `no-store`, sandboxed CSP.
- V7. Store-only display statuses (`verified | pending | unverified | suspended`): `suspended` blocks publishing challenges (`saveChallenge`). **Gap:** no server equivalent. See §9.

### 3.8 Fraud, moderation, appeals (shared/challenge-risk.ts, server/fraud, admin routes)
- F1. Indicators never suspend, block or penalise automatically. They create flags for human review.
- F2. Challenge indicators: external payment request (high), misleading promises (medium), hiring without vacancy (low), unpaid effort > 8 h (medium, high above 16 h), effort cap > 2.5× estimate (low), near-duplicate posting from the same company, Jaccard ≥ 0.7 (low; medium at ≥ 2 duplicates).
- F3. Submission indicators: the same evidence URL claimed by ≥ 2 engineers (high); the same evidence reused across challenges by one engineer (medium); identical explanations ≥ 40 chars (medium).
- F4. Repeated complaints: ≥ 3 **distinct** reporters with open reports on the same target → flag (medium; high at ≥ 5 reporters).
- F5. Rapid evidence checks: ≥ 8 evidence checks in 10 min → low flag.
- F6. Flag dedupe per (rule, subject type, subject id); dismissed flags stay dismissed; re-raise updates evidence.
- F7. Appeals: the subject can appeal with ≥ 20 chars; a `confirmed` flag goes back to `investigating`.
- F8. Resolutions confirmed or dismissed need a note ≥ 10 chars.
- F9. Reports: rate limited (10 per 10 min); must have reason ≥ 3 and details ≥ 10 chars.

### 3.9 Evidence checks (server `verification/github-pr.ts`, `figma-file.ts`, `src/services/evidence-flow.ts`)
- E1. Authorship statements are always shown. A matching GitHub username is **not** proof. Figma access does not prove design authorship.
- E2. GitHub PR authorship: `opened-by-connected-account`, `author-mismatch`, `unverified-no-connected-account`, `unknown-inaccessible`. Repo must match the challenge's expected repo when set.
- E3. Figma authorship: `connected-account-saved-versions` (partial evidence), `unverified-authorship`, `figma-not-connected`, `unknown-inaccessible`.
- E4. Company review remains mandatory (in the statement text).

### 3.10 Accounts and security (server `auth/*`, `lib/crypto.ts`, `config.ts`, `app.ts`)
- U1. Passwords: scrypt (N configurable), 10–200 chars. v2 moves to **argon2** (brief), with a migration path for existing scrypt hashes.
- U2. Registration: role `engineer | company` only; **admin is granted only from `ADMIN_EMAILS`**, never client-chosen. Keep.
- U3. Sessions: random 32-byte token, stored hashed (sha256), `httpOnly`, `sameSite=lax`, `secure` on https, TTL 72 h. v2 adds CSRF tokens (not in the current server).
- U4. Login failures are audited (email recorded, no password). Keep.
- U5. Rate limits: auth 10/min, verification 20/min, uploads 10/min, submit 5/min, fraud challenge check 30/min, global 300/min. Keep and extend to AI endpoints (brief).
- U6. OAuth tokens encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`). Audit `scrub()` redacts keys matching `token|secret|password|code_verifier|authorization|cookie`. Keep.

### 3.11 Marketplace (src/lib/filters.ts, matching.ts)
- M1. Only `published` challenges are listed.
- M2. Filters: text query (title, summary, company, field, technologies), all selected technologies must be present, difficulty, category, compensation (any/paid/≥300/≥500/bounty; unpaid counts as 0), hiring-only, saved-only.
- M3. Sort keys: match, newest, deadline, compensation, applicants.
- M4. Current "match" is the deterministic `computeMatch` (weights skills 0.55, difficulty 0.15, interests 0.15, availability 0.15). It is a prototype. The live server uses Gemini. **v2 replaces both with `pow_ml` through `ai/services.py`.** Keep the labels `AI`/`Rules` and the "relevance, not a hiring prediction" copy.

### 3.12 AI explanation guardrails (server `ai/explain.ts`)
- G1. Explanation rejected if it contains years of experience, certification claims, hiring guarantees/probabilities, percentages, or demographic terms (gender, age, nationality, ethnic, religion, disability, marital, pregnancy). **Port this filter** to the explanation rendering in v2 even though `pow_ml` should never receive demographic data.

## 4. Endpoint list (v2 target, by app)

Existing live endpoints are kept under the same paths where possible (`/api/...`), so the frontend migration is mechanical. Notes mark changes.

| App | Method & path | Purpose | Notes |
|---|---|---|---|
| accounts | POST `/api/auth/register` | create account | role `engineer|company` |
| accounts | POST `/api/auth/login` | session | |
| accounts | POST `/api/auth/logout` | end session | |
| accounts | GET `/api/auth/me` | current user + roles | |
| accounts | GET `/api/auth/csrf` | CSRF token | **new** |
| accounts | GET/PUT `/api/engineer/profile` | engineer profile | **new** (store `updateEngineerProfile`) |
| accounts | POST `/api/auth/password-reset`, `/api/auth/verify-email` | reset / verify | **new**, Phase 8 |
| companies | GET/PUT `/api/company/profile` | company profile | exists |
| companies | GET `/api/company/verification` | status + requests + docs | exists |
| companies | POST/DELETE `/api/company/evidence[/:id]` | upload/delete documents | exists |
| companies | POST `/api/company/verification/submit` | submit for review | exists |
| companies | GET `/api/companies/:id` | public profile | **new** (`CompanyProfilePage`) |
| companies | CRUD `/api/company/members` | memberships: reviewer, recruiter | **new** |
| companies | CRUD `/api/company/vacancies` | vacancies | **new** |
| challenges | GET `/api/challenges` | marketplace (filters, sort) | **new** |
| challenges | GET `/api/challenges/:id` | details | **new** |
| challenges | POST/PUT `/api/company/challenges[/:id]` | create/edit (draft) | **new** |
| challenges | POST `/api/company/challenges/:id/publish` | publish | **new** |
| challenges | POST `/api/company/challenges/:id/archive` | archive | **new** |
| challenges | POST `/api/company/challenges/:id/restore` | restore | **new** |
| challenges | POST `/api/challenges/:id/apply` | apply | **new** |
| challenges | PUT `/api/challenges/:id/save` | save/unsave | **new** |
| challenges | GET `/api/me/applications` | engineer applications | **new** |
| quizzes | GET `/api/challenges/:id/quiz` | questions **without** answers | **new** |
| quizzes | POST `/api/challenges/:id/quiz/attempts` | start attempt (server clock) | **new** |
| quizzes | POST `/api/quiz-attempts/:id/submit` | submit (rejected after deadline) | **new** |
| workspace | GET `/api/challenges/:id/workspace` | workspace state for engineer | **new** |
| workspace | PUT `/api/challenges/:id/milestones/:mid` | toggle milestone | **new** |
| workspace | PUT `/api/challenges/:id/submission` | save draft | **new** |
| workspace | POST `/api/challenges/:id/submission/submit` | submit solution | **new** |
| workspace | POST `/api/submissions/:id/evidence/check` | run PR/Figma check | exists as `/api/verification/github-pr` and `/figma-file`; re-scope to submission |
| reviews | GET `/api/reviewer/queue` | reviewer's company queue | **new** |
| reviews | GET `/api/reviewer/submissions/:id` | evaluation view | **new** |
| reviews | POST `/api/submissions/:id/review/start` | move to under-review | **new** |
| reviews | POST `/api/submissions/:id/evaluation` | decision + rubric | **new** |
| reviews | POST `/api/fraud/reports` (type `dispute`, target submission) | open a dispute | reuses the report endpoint; no separate dispute API |
| certificates | POST `/api/submissions/:id/certificate` | issue | **new** |
| certificates | GET `/api/me/certificates`, `/api/certificates/:id` | list/view | **new** |
| certificates | GET `/api/verify/:id` | public verification (signed) | **new**, replaces client-only lookup |
| recruitment | GET `/api/recruiter/pipeline` | pipeline entries for the company | **new** |
| recruitment | POST `/api/recruiter/pipeline` | add from talent pool | **new** |
| recruitment | POST `/api/recruiter/pipeline/:id/stage` | move stage (with rules) | **new** |
| recruitment | POST `/api/recruiter/pipeline/:id/invitations` | invite | **new** |
| recruitment | POST `/api/invitations/:id/respond` | engineer accepts/declines | **new** |
| recruitment | POST `/api/recruiter/pipeline/:id/offers` | create offer | **new** (§2) |
| recruitment | GET `/api/me/recruitment` | engineer's status | **new** |
| notifications | GET `/api/notifications`, POST `/api/notifications/read` | list/mark | **new** |
| moderation | POST `/api/fraud/reports` | report | exists |
| moderation | GET `/api/fraud/my-flags`, POST `/api/fraud/flags/:id/appeal` | appeals | exists |
| moderation | POST `/api/fraud/challenge-check` | indicators preview | exists |
| admin | GET `/api/admin/verification/queue`, `/:companyId`, POST `/requests/:id/decision` | verification queue | exists |
| admin | GET/PATCH `/api/admin/fraud/flags[/:id]`, GET/PATCH `/api/admin/fraud/reports[/:id]` | moderation | exists |
| admin | GET `/api/admin/audit` | audit log | exists |
| admin | GET `/api/ai/info` | predictor info + revisions + rates | **new**, Phase 6 |
| integrations | GET `/api/integrations`, `/:provider/connect`, `/:provider/callback`, POST `/:provider/sync`, `/:provider/disconnect`, PUT/DELETE `/api/integrations/linkedin/manual-url` | OAuth & links | exists |
| ai | GET `/api/matches` (→ `PredictorProtocol.rank`); GET `/api/challenges/:id/candidates` (→ `rank_candidates`); GET `/api/submissions/:id/draft` (→ `score`); GET `/api/me/skills` (→ `skill_levels`, cached on profile); GET `/api/ai/info` (→ `info()`, admin) | AI endpoints | **new**, Phase 6, via `ai/services.py` only. Rules predictor now; model path blocked by CONTRACT_REQUESTS #5 |
| ai | POST `/api/matching/explain` | explanation | **remove**. Explanations come from `MatchOut.reasons`, not an LLM |
| health | GET `/api/health` | health | exists |

Endpoints marked "exists" are in `server/src/*`; "new" ones are built from the store actions in §3.

## 5. Page → endpoint mapping (src/pages and routes in src/App.tsx)

| Route | Roles | Data (v2) | Store action(s) today |
|---|---|---|---|
| `/` LandingPage | public | static | — |
| `/login`, `/register`, `/select-role` | public | auth endpoints | `login`, `register`, `logout` |
| `/verify/:certificateId` VerifyPage | public | `GET /api/verify/:id` | local lookup |
| `/portfolio/:engineerId` | public | `GET /api/engineers/:id/portfolio` (**new**) | read |
| `/engineer` EngineerDashboard | engineer | `/api/me/applications`, `/api/me/recruitment`, `/api/notifications`, profile | reads |
| `/engineer/profile` ProfilePage | engineer | `/api/engineer/profile`, `/api/me/skills` (P6) | `updateEngineerProfile` |
| `/challenges` MarketplacePage | auth | `/api/challenges`, `/api/me/saved` | `toggleSaved` |
| `/challenges/:id` ChallengeDetailsPage | auth | `/api/challenges/:id`, `/api/challenges/:id/quiz` (metadata), state | `applyToChallenge` (+ ApplyDialog) |
| `/companies/:id` CompanyProfilePage | auth | `/api/companies/:id` | read |
| `/quiz/:challengeId` QuizPage | engineer | `/api/challenges/:id/quiz`, attempt endpoints | `submitQuizAttempt` |
| `/quiz/:challengeId/results` | engineer | attempt result | read |
| `/workspace/:challengeId` WorkspacePage | engineer | `/api/challenges/:id/workspace` | `toggleMilestone` |
| `/workspace/:challengeId/submit` SubmissionPage | engineer | draft + submit + evidence checks | `saveSubmissionDraft`, `submitSolution`, `attachEvidenceChecks` |
| `/certificates` MyCertificatesPage | engineer | `/api/me/certificates` | read |
| `/certificates/:id` CertificateViewerPage | auth | `/api/certificates/:id` | read |
| `/recruitment` RecruitmentStatusPage | engineer | `/api/me/recruitment`, invitations | `respondToInvitation` |
| `/integrations` IntegrationsPage | engineer | `/api/integrations`, OAuth | `linkIntegration`, `unlinkIntegration` |
| `/company` CompanyDashboard | company | company KPIs, challenges, applications | reads |
| `/company/verification` CompanyVerificationPage | company | verification endpoints | `setCompanyVerification` (admin path) |
| `/company/challenges` ManageChallengesPage | company | `/api/company/challenges` | `setChallengeStatus` |
| `/company/challenges/new`, `/:id/edit` ChallengeFormPage | company | `/api/company/challenges` | `saveChallenge` |
| `/reviewer` ReviewerDashboard | reviewer | `/api/reviewer/queue` | reads |
| `/reviewer/submissions/:id` EvaluationPage | reviewer | evaluation endpoints; AI draft (P6) | `startReview`, `evaluateSubmission`, `approveCertificate` |
| `/recruiter` RecruiterDashboard | recruiter | `/api/recruiter/pipeline` | reads |
| `/recruiter/pipeline` PipelinePage | recruiter, company | pipeline endpoints; candidate ranking (P6) | `shortlistCandidate`, `inviteToInterview`, `moveRecruitmentStage`, `addToPipeline` |
| `/admin` AdminDashboard | admin | admin endpoints; AI status (P6) | `updateReportStatus`, `setCompanyVerification` |
| `/notifications` | auth | `/api/notifications` | `markNotificationRead`, `markAllNotificationsRead` |
| `/settings`, `/account` | auth | `/api/auth/me`, profile | `updateUser`, `setTheme`, `resetDemo` |
| `/*` NotFoundPage | public | — | — |

Also: `src/components/layout/RoleSwitcher.tsx` and `src/hooks/use-switch-user.ts` are demo-only; removed from production builds in Phase 7 (kept in demo mode).

## 6. Event mapping (against pow-ml v0.3.0 contract)

Contract: `pow_ml/events.py` defines 12 `EventType`s, each with a strict payload model. Envelope: `id, type, actor_id, entity_id, model_version, created_at, payload`. Events are written in the same transaction as the action (or `transaction.on_commit`), validated with `validate_payload` before insert.

| Contract event | Payload (contract) | App action (source) | Notes |
|---|---|---|---|
| `match_impression` | `position, score, source, model_version, feature_snapshot` | rank in `rank_for_engineer` / `rank_candidates` | **blocked: `feature_snapshot` not returned by predictor (CONTRACT_REQUESTS #1)** |
| `challenge_viewed` | `source?` | challenge details page load | |
| `challenge_saved` | `saved` | `toggleSaved` | |
| `applied` | `challenge_id` | `applyToChallenge` | |
| `quiz_answer` | `question_id, skill, difficulty, correct, time_ms` | each answer at quiz submit | **needs `skill` and `difficulty` per question in the app's quiz bank (Phase 3 data-model change)** |
| `quiz_completed` | `quiz_id, questions, pass_rate` | `submitQuizAttempt` | `pass_rate` = correct / total |
| `submission_created` | `challenge_id` | first `saveSubmissionDraft` / `submitSolution` | |
| `draft_score_shown` | `submission_id, draft, confidence, source` | reviewer opens the AI draft panel | **draft criteria blocked by CONTRACT_REQUESTS #2** |
| `evaluation_submitted` | `submission_id, final, decision, draft, overridden` | `evaluateSubmission` | decision mapped: `accepted→accept`, `rejected→reject`, `revision-requested→needs_work`; rubric blocked by #2 |
| `certificate_issued` | `certificate_id, challenge_id` | `approveCertificate` | |
| `pipeline_stage_changed` | `from_stage, to_stage` | `shortlistCandidate`, `inviteToInterview`, `moveRecruitmentStage`, `respondToInvitation` | invitations are logged as stage changes (no invitation event in the contract) |
| `hired` | `vacancy_id?` | recruiter moves `offer → hired` | only after an `Offer` record exists (§2) |

Indexes: `(type, created_at)`, `(actor_id)`, `(entity_id)`. Admin list filters by `type` and `model_version`. Export: `export_events --since` writes Parquet, which `pow-ml` reads through `pow_ml.data.extract`.

Not in the contract and therefore not logged as events: verification decisions, fraud flags, reports, appeals and notifications. They stay in the audit log (§3.7–3.8).

## 7. Migration risks

1. **Data does not migrate.** The core workflow was only in browsers (`pow-app` localStorage). There is no server copy to migrate. Real users have none; demo users come from `seed_demo`. State this in `docs/DEPLOYMENT.md`.
2. **Schema gaps.** `users.role` check allows only `engineer | company | admin`. Migrations 1–2 must be superseded by Django migrations; a data migration must map existing rows to Groups. Keep `companies.status` values.
3. **Roles.** `reviewer` and `recruiter` are not roles on the server today; a reviewer is a company member. This changes authorisation for the reviewer page.
4. **Embeddings.** `ai_embeddings.embedding vector(768)` and `matching_results` are tied to Gemini embeddings. Do not migrate them; drop them in favour of `pow_ml`. Gemini cache rows must not be read by v2.
5. **Password hashes.** Existing scrypt hashes need either a verify-then-rehash path to argon2 at login or a forced reset (Phase 8). Choose before Phase 2.
6. **Evidence blobs.** Documents live in `company_verification_evidence` with storage keys and in `evidence_blobs` (Postgres bytea) for Vercel. v2 uses `django-storages`. Existing files need a copy step, or the rows are re-uploaded by companies (they are still `UNVERIFIED`/`MORE_INFORMATION_REQUIRED` in most cases — check before deciding).
7. **Database engine.** Dev uses PGlite (embedded Postgres); v2 targets real Postgres 16 + pgvector. Check any SQL that depends on PGlite behaviour (e.g., `xmax` in the flag upsert is Postgres-specific and fine).
8. **Deployment shape.** Today: one Vercel function behind `/api/*` (`api/[...path].ts`). v2: Django on Railway (web, worker, beat, Redis). The Vercel rewrite changes, and cookies must be same-site (`/api` rewrite keeps them same-origin).
9. **Quiz answers in the bundle.** `src/data/quizzes.ts` ships the correct answers to the browser. Once the server grades, the bank's answers move server-side only (`QuizBank` seed), and the public `/api/challenges/:id/quiz` must strip `correct` and `explanation`.
10. **Recruitment "offer" stage.** The store can reach `offer` without an Offer record. The v2 Offer row changes this flow; the seed data may need an offer per demo candidate.
11. **Notification fan-out.** The store fans out by role lookups on `companyId`. v2 must derive recipients from memberships, not from `users.companyId`.
12. **Email.** The server sends no email today (verified by grep: no mail library or SMTP code). Phase 8 adds password reset and email verification with a console backend in dev; production needs a provider decision.

## 8. Phase plan (refined from the brief)

- **Phase 1** — Monorepo: `web/` move, Django skeleton, Ninja health endpoint, docker-compose, Makefile, CI. **Blocker:** `pow-ml` repo does not exist. Phase 1 can proceed without the editable install by making the AI dependency optional (guarded import in `ai/apps.py`) and marking it blocked in `STATUS.md`. This is a judgement call — flagged in §9.
- **Phase 2** — Accounts (Groups incl. reviewer/recruiter, argon2, CSRF), companies, membership, verification ported from `company-checks.ts` and `routes.ts`, admin decisions, tests for every rule in §3.7.
- **Phase 3** — Challenges, applications, saved, quiz banks (server-held answers), server timer, attempt limits, events.
- **Phase 4** — Submissions, evidence checks ported from `github-pr.ts`/`figma-file.ts`, lifecycle, evaluations, certificates with HMAC verify.
- **Phase 5** — Pipeline, Offers, invitations, notifications, reports, fraud (`challenge-risk.ts` port to Python, parity-tested against the TS on the same fixtures), appeals, audit.
- **Phase 6** — AI: `ai/services.py` only; rules fallback; routing; shadow; events; no-demographics test. **Blocked until** the contract is readable.
- **Phase 7** — Frontend data layer via TanStack Query; demo mode via `seed_demo`; remove Gemini.
- **Phase 8** — E2E port of the 24-step flow; security; remove `server/` and `shared/` only after parity tests.
- **Phase 9** — Deploy and docs.

Parity checks (for §3) are the acceptance criteria: each rule above gets a test named after its ID (e.g., `test_quiz_pass_threshold_Q1`).

## 9. Open questions and decisions

The answers were not supplied, so the recommendations below were applied. Each one can be changed.

1. **pow-ml missing → resolved.** The repo exists (`v0.3.0`). Added as an editable path dependency (`../../pow-ml`, core extras only). The `serve` extra is deferred to Phase 6 (torch is large).
2. **`gh` missing.** Still open for opening PRs from this machine. PR #1 was merged by you (see §11).
3. **Store `verification: suspended`.** Recommendation applied: a separate admin-only `is_suspended` flag on `Company`, which blocks publishing. Not part of the verification status enum. Built in Phase 5 with moderation.
4. **Dispute.** Applied: a dispute is a report of type `dispute` against a submission (§2).
5. **Certificate revocation.** Applied: the `revoked` field exists and nothing sets it yet. Built with the certificate phase (Phase 4).
6. **Password migration.** Applied: no legacy scrypt data migration. Accounts from the old server need a password reset, which comes with email in Phase 8. Phase 2 uses argon2 for all new passwords.
7. **Roles model.** Applied: Django Groups for `engineer, company, reviewer, recruiter, admin`, plus `CompanyMembership` (`reviewer` / `recruiter`) scoping company-level access. Owners are implicit members.
8. **Who may review.** Applied: only a `reviewer` membership of the issuing company can review, so a company owner cannot review its own work unless added as a reviewer.

Also settled during Phase 2:
- Accounts that already hold another role cannot join a company as reviewer or recruiter (`role_conflict`).
- Admins cannot decide on their own company.

## 10. Next step

Phase 2 (accounts, companies, verification) is implemented. Phase 3 (challenges and quizzes) is next. Its quiz data model must carry `skill` and `difficulty` per question for `quiz_answer` events.

## 12. Pilot milestone (after Phase 9)

- **Who:** 2–3 companies or clubs posting 5–10 real challenges; 30–50 real engineers; their company reviewers.
- **Synthetic rows:** `users.is_synthetic` and `events.is_synthetic` mark seed and demo data. Seed commands always write `true`. Events inherit the flag from their actor. `export_events` excludes synthetic rows unless `--include-synthetic` is given, and writes a manifest with row counts and a SHA-256.
- **AI data page** (`GET /api/ai/data`, admin; UI in Phase 7 admin): live counts of real labelled outcomes. Ranking outcome = one shown challenge for one real engineer, with a funnel shown → applied → passed → accepted. Graded submissions and quiz answers are counted from real rows. Gate B targets: ranking outcomes ≥ 300, quiz answers ≈ 1000, graded submissions ≈ 200.
- **Not yet:** `seed_demo` (Phase 7), the Supabase database (pending owner login), and the `pow_ml_reader` role.

## 11. History

- Phase 0: this plan (commit `a81b344`).
- PR #1 `v2 → main` was merged by the project owner. `main` now contains the v2 workspace, Phase 1 and the Phase 0 plan.
