# Feature status

What actually works, what needs credentials, and what is still simulated. Updated 2026-10-18.

Legend: **Live** = real, server-side, verified by tests · **Needs credentials** = fully implemented, inactive until you configure the provider · **Demo** = simulated in the browser, labelled as such in the UI.

## Modes

| | Demo mode (`VITE_APP_MODE=demo`, default) | Live mode (`VITE_APP_MODE=live`) |
| --- | --- | --- |
| Backend | none | Fastify API in `server/` |
| Identities | fictional demo accounts (role switcher) | real accounts (scrypt passwords, httpOnly session cookies) **plus** the demo accounts, never merged |
| Matching | rule-based, labelled `rules` | Gemini embeddings + rules, labelled `AI`; rule-based fallback labelled with the reason |
| Integrations | link-only, labelled "Demo — simulated" | OAuth (GitHub, Figma, LinkedIn) with encrypted server-side tokens |
| Evidence checks | none ("not checked" shown to reviewers) | GitHub PR + Figma file checks attached to submissions |
| Company verification | demo companies show a dashed `demo` label, never a verified badge | evidence-based request → automated checks → admin decision |
| Fraud / moderation | local demo queue + rule scan over demo data | server flags, reports, appeals, audit log |

The mode is chosen at build time. Live mode never silently falls back to demo behaviour: if the API is down the header shows **Live · API down** and live-only features show an explicit unavailable state.

## Feature matrix

| Feature | Status | Notes |
| --- | --- | --- |
| Real authentication | **Live** | Email + password, scrypt, server sessions, CSRF protection. Admin role only via `ADMIN_EMAILS`. |
| AI matching (embeddings) | **Live** (Gemini key configured) | `gemini-embedding-001`, 768d, pgvector cache. See `AI_MATCHING.md`. |
| AI explanations (LLM) | **Live** | `gemini-3.5-flash-lite`, output validated against the input facts; template fallback. |
| Recruiter candidate ranking | **Live** | Same engine, challenge → engineers. |
| Rule-based fallback | **Live** | Used and labelled when the provider is unavailable, or always in demo mode. |
| GitHub OAuth + contribution import | **Needs credentials** | `GITHUB_CLIENT_ID/SECRET`. Imports public repos, languages, PRs, commits. |
| GitHub PR verification | **Live** (works without OAuth for public PRs) | Unauthenticated: 60 req/h. Authorship is only confirmed with a connected account. |
| Figma OAuth + file evidence | **Needs credentials** | `FIGMA_CLIENT_ID/SECRET`. Authorship never claimed from access alone. |
| LinkedIn OpenID Connect | **Needs credentials + LinkedIn product approval** | Name + verified email only. Manual profile URLs are labelled unverified. |
| GitLab | **Not implemented** | Links accepted as evidence but not checked. |
| Company verification workflow | **Live** | Uploads, automated checks (DNS/MX, domain consistency, duplicates, impersonation, disposable email), admin decisions, history. |
| Official business-registry lookup | **Not available** | No authoritative API adapter is configured (including Tunisia's RNE). Admins check registration numbers manually; the UI says so. |
| Fraud indicators | **Live** | Transparent rules; flags never suspend anyone. Admin review + user appeals. |
| Audit trail | **Live** | Auth, integrations, evidence, verification, moderation. Secrets are redacted. |
| Challenges, quizzes, submissions, reviews, certificates, pipeline | **Demo** | Still in the browser store (localStorage). See limitations. |
| Certificate verification page | **Demo** | Reads browser data; not cryptographic. |

## Known limitations

- **Core workflow data is still local.** Challenges, quizzes, submissions, evaluations, certificates and the recruitment pipeline live in the browser store in both modes. Live-mode features (matching, evidence checks, verification, moderation) operate alongside it. Moving the workflow to the API is the next step; the database schema already has the identity and evidence side.
- **Live and demo roles are separate.** Pages such as Company verification or Admin need both the matching demo role (for navigation) and a live account with the right server role (for authorization). The server only trusts the live session.
- **Evidence checks attach to the demo submission** in the engineer's browser. Reviewers see them when using the same browser. The server keeps its own copy in `github_contributions` / `figma_evidence`.
- **Repository match is by name.** GitHub returns the canonical repo name; renamed or transferred repositories (e.g. `facebook/react` → `react/react`) are reported as "doesn't match" and need human judgement.
- **LinkedIn** does not expose public profile URLs through OpenID Connect, so a connected account cannot be linked to a profile URL automatically.
- **Matching thresholds** were calibrated on the 12 seed challenges (see `AI_MATCHING.md`); a larger catalogue should be re-calibrated.
- **PGlite** is single-process. Use `DATABASE_URL` (Supabase/Postgres with `pgvector`) for anything multi-instance.
- **Not production-ready:** no email verification or password reset, no malware scanning of uploads, no object storage, no key rotation tooling.
