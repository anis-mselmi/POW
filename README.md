# POW

**Prove your skills. Solve real problems. Get hired.**

A skills-verified engineering recruitment platform: engineers solve scoped, compensated challenges from companies; company engineers review the work; accepted contributions earn certificates and feed a recruitment pipeline.

It runs in two explicit modes:

- **Demo mode** (default). Everything runs in the browser with fictional data: role switcher, seeded companies, rule-based matching, simulated integrations, and "demo" labels on every company badge.
- **Live mode.** A TypeScript API (`server/`) adds real accounts, **Gemini-powered semantic matching**, GitHub/Figma/LinkedIn **OAuth**, server-side **evidence checks** for pull requests and Figma files, **evidence-based company verification**, a **fraud-indicator engine** with human review and appeals, and an **audit trail**.

See [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md) for exactly what is real, what needs credentials, and what is still simulated.

## Quick start

```bash
npm install

# Demo mode — no backend
npm run dev                        # http://localhost:5173

# Live mode
cp server/.env.example server/.env # add GEMINI_API_KEY, TOKEN_ENCRYPTION_KEY, ADMIN_EMAILS, optional OAuth apps
echo VITE_APP_MODE=live > .env.local
npm run dev:all                    # web on :5173 + API on :8787 (Vite proxies /api)
```

The API uses embedded PostgreSQL (PGlite with pgvector) under `server/.data/` by default. No database install is needed. Set `DATABASE_URL` to use Supabase or another Postgres with the `vector` extension.

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:server` / `npm run dev:all` | web / API / both |
| `npm run typecheck` | frontend + server TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Vitest: frontend, store, server API (in-memory DB, mocked providers) |
| `npm run build` | type-check + production build |
| `npm run test:e2e` | Playwright 24-step demo flow (demo mode) |
| `npm run test:e2e:live` | Playwright live flow against an isolated API (needs network; uses `server/.env` for Gemini) |

Requires Node 20+.

## Deploying to Vercel

The repo is Vercel-ready (`vercel.json`). Import it, and it deploys in demo mode as-is. For live mode, add a Postgres database with pgvector (Neon or Supabase) and set `VITE_APP_MODE=live`, `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, `ADMIN_EMAILS` and `GEMINI_API_KEY`. The API runs as one Vercel function behind `/api/*` on the same domain. Full guide: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Documentation

- [`docs/AI_MATCHING.md`](docs/AI_MATCHING.md): embeddings, scoring, calibration, fallback, guardrails
- [`docs/REAL_INTEGRATIONS.md`](docs/REAL_INTEGRATIONS.md): OAuth setup, scopes, PR/Figma verification, LinkedIn limits
- [`docs/COMPANY_VERIFICATION.md`](docs/COMPANY_VERIFICATION.md): verification workflow, checks, badge rules, fraud rules
- [`docs/SECURITY.md`](docs/SECURITY.md): controls and known gaps
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Vercel deployment, environment variables, limits

## 5-minute demo script

Use **Switch role** (top right) to jump between accounts — every role shares the same local data.

1. **Nadia Karimi (Company)** → *Create challenge* → **Fill with sample** → **Publish challenge**.
2. **Yasmine Ben Ali (Engineer)** → *Challenges* → search “grid alerts” → open it → **Apply** → **Start Qualification Quiz** → pass it.
3. **Enter challenge workspace** → tick a milestone → **Submit solution** with a GitHub PR URL + explanation.
4. **Rafael Costa (Reviewer)** → open the submission → **Start review** → score the rubric → **Accept** (tick “recommend for interview”) → **Approve certificate issuance**.
5. **Yasmine** → *Certificates* → view it → **Verification page** (`/verify/POW-2026-04xx`).
6. **Leila Mansour (Recruiter)** → *Pipeline* → **Shortlist** Yasmine → **Invite to interview**.
7. **Yasmine** → *Recruitment* → **Accept invitation** → status moves to **Interview**.
8. **Alex Morgan (Admin)** → review reports, approve Orbitly's verification.

*Settings → Reset demo data* restores the original seed at any time.

## Features

- **Landing page** — hero, how it works, problems, engineer/company features, marketplace preview, qualification & review, integrations concept, certificates, recruitment, FAQ, footer.
- **Demo auth** — login (email of any demo account), registration (creates local accounts; new companies enter the verification queue), role selection, one-click role switcher, logout, profile settings.
- **Engineer** — dashboard (KPIs, profile completion, recommendations, applications, pending quizzes, contributions, certificates, invitations, notifications), editable profile with skills and contributions timeline, public portfolio, integrations (link-based, format-validated), recruitment status with accept/decline.
- **Marketplace** — 12 seeded challenges across 3 categories; search, technology/difficulty/category/compensation filters, hiring-only and saved toggles, 5 sort orders; match ring per card.
- **Challenge details** — description, requirements, quiz info, evaluation criteria, submission instructions, milestones, vacancy, reviewer, ownership terms; actions adapt to the engineer's state (apply → quiz → retake/locked → workspace → certificate).
- **Qualification quizzes** — 9 banks (Java, Spring Boot, Python, React, TypeScript, SQL, Git, Machine Learning, UX & Design); single/multi-select/code-reading; 8-min timer with auto-submit; navigator; auto-grading; explanations; 3-attempt retake rule.
- **Workspace & submission** — overview, milestone checklist, resources, submission form (zod-validated PR/repo/Figma URLs), reviewer feedback, status timeline, dispute action. Lifecycle: Draft → Submitted → Under Review → Revision Requested → Accepted / Rejected.
- **Company** — dashboard with KPIs and charts (funnel, applicants per challenge), challenge form (validation, draft, preview, publish, edit), manage table (publish/archive/restore).
- **Reviewer** — queue with tabs, evaluation page with evidence, engineer profile, quiz history, six-criteria rubric (radar + bars), decisions with confirmation, certificate approval.
- **Certificates** — branded printable certificate with QR code (browser print → PDF), viewer, public `/verify/:certificateId` page with demo disclaimer.
- **Recruitment** — recruiter dashboard (stage chart, interviews, reviewer recommendations, talent pool), drag-and-drop Kanban pipeline with stage rules (hired only after an offer; never automatic), candidate sheet, interview invitations.
- **AI matching (simulated)** — deterministic weighted scoring in `src/lib/matching.ts` (skills 55%, difficulty 15%, interests 15%, availability 15%) with matched/missing skills and suggestions; swap `computeMatch` for a real service.
- **Trust & safety** — verification badges, report challenge/user, disputes, transparent compensation + effort caps, ownership notes, admin dashboard (reports, verification, certificate workflow, policies).
- **Notifications** — generated by every workflow action; bell popover + full page; read/unread.
- Light/dark/system theme, responsive layout, lazy-loaded routes.

## Architecture

```
server/src/        Fastify API — auth, ai, integrations, verification, fraud, admin, database (migrations)
shared/            pure rules shared by server and client (challenge/submission risk indicators)
src/services/      API client, live session, matching, integrations, verification, admin
src/
  types/           strict domain model (User, EngineerProfile, Challenge, QuizAttempt, …)
  data/            centralized, coherent seed data (8 engineers, 5 companies, 12 challenges, 9 quiz banks, …)
  lib/             pure domain logic — quiz grading, workflow rules, matching, filters, validation
  store/           Zustand store = mock service layer (all mutations + rules), persisted with versioned migration
  hooks/           session/selectors/theme hooks
  components/ui    shadcn/ui components
  components/…     layout (shell, guards, role switcher), shared UI (cards, badges, certificate…)
  pages/           26+ routed pages, lazy-loaded
e2e/               Playwright demo-flow test
```

Components never touch `localStorage` directly — all state changes go through store actions that enforce rules (e.g. certificates require an accepted submission *and* a reviewer from the issuing company).

## Testing

- `src/lib/*.test.ts` — quiz grading & retake rules, eligibility, submission transitions, certificate issuance rules, recruitment stage rules, matching, filtering/sorting, URL validation.
- `src/store/flow.test.ts` — the full 24-step demo flow at store level, role guards, revision cycle, moderation, notifications, integrations, registration, localStorage persistence & rehydration.
- `src/pages/pages.test.tsx` — RTL tests for marketplace filtering/saving, role guards, login, challenge form validation + publish, the timed quiz UI, verification page.
- `e2e/demo-flow.spec.ts` — Playwright drives the real UI through all 24 steps, plus a reload persistence check.

## Known limitations (demo workflow)

- No backend: data lives in one browser's `localStorage`; other browsers/devices won't see it (including certificate verification).
- Authentication is simulated; passwords are neither checked nor stored.
- Company verification, integrations (no OAuth), and evidence links are not verified — URLs are format-checked only.
- Certificates have no digital signature; the verification page is a simulation.
- Matching is a deterministic heuristic, not machine learning.
- Quizzes are short demo banks, not validated assessments; the timer runs client-side.
- PDF export uses the browser's print dialog (“Save as PDF”).
- Seed dates are set around October 2026; challenge deadlines will eventually pass and close applications.
