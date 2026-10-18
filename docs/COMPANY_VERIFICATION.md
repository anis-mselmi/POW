# Company verification & fraud prevention

## Workflow

```
UNVERIFIED ──submit──▶ PENDING_REVIEW ──admin──▶ VERIFIED
                             │                 ├─▶ REJECTED ─────────────┐
                             │                 └─▶ MORE_INFORMATION_REQUIRED ─┤
                             └──────────────── resubmit ◀────────────────┘
```

1. A **live company account** saves its details: legal name, ISO country, registration number, website, company email domain, address, and the representative's name and role.
2. It uploads documents: PDF, PNG or JPEG, up to 10 MB each, at most 8.
   - The type is detected from the file's **content** (magic bytes), not its name or declared MIME.
   - Files are stored under random names outside any web root with mode 0600, and hashed with SHA-256.
   - A document byte-identical to another company's raises a `document-reused-by-another-company` flag.
3. **Submit** runs the automated checks and locks the details while the request is pending.
4. An **administrator** (server role `admin`, granted only through `ADMIN_EMAILS`) records VERIFIED, REJECTED or MORE_INFORMATION_REQUIRED:
   - Rejecting or requesting information requires a note.
   - VERIFIED requires uploaded documents. If any check failed, it also requires explicit acknowledgement plus a written justification.
   - Admins cannot review their own company. Every decision is stored in `admin_reviews` and `audit_logs`.

## Automated checks (`server/src/verification/company-checks.ts`)

| Check | How | Fail means |
| --- | --- | --- |
| Official website | URL parse + public-suffix list (`tldts`); IPs and localhost rejected | not a public domain |
| Website ↔ email domain | registrable domains must match | inconsistent business information (low flag) |
| Representative uses company email | account email domain vs company domain | warning only |
| Email reputation | small curated disposable and free-mail lists | suspicious email domain (medium flag) |
| Email domain MX | DNS `MX` lookup, 4 s timeout | the domain cannot receive mail |
| Website DNS | DNS `A` lookup | the website does not resolve |
| Duplicates | same name + country, same registration number + country, or same website domain | duplicate registration (high flag) |
| Impersonation | name ≥ 85% similar (Levenshtein) to a **verified** company with a different domain | impersonation indicator (high flag) |
| Documents | at least one uploaded | — |
| Official business registry | **not performed** | no authoritative adapter exists |

We only resolve DNS; we never fetch the company's website, so a malicious URL cannot make the server issue requests (no SSRF).

**Tunisian RNE and other registries:** no official, authorized API adapter is integrated. The check reports `not-performed`, and administrators must verify the registration number manually. The badge never claims otherwise.

## Badge rules

- **Demo companies** (the fictional dataset) never show a verified badge. They show a dashed `demo` label with a tooltip explaining they are fictional.
- **Live companies** show **Verified company** only when:
  1. required evidence has been collected,
  2. the checks were run and recorded, and
  3. an administrator approved them.

  The description reads "Documents reviewed and approved by a SkillBridge administrator, with automated domain and duplicate checks recorded" — accurate to what was done.

## Document access

`GET /api/evidence/:id/download` is limited to the owning company and administrators. Every view is audited. Responses are served with:
- `Content-Disposition: attachment`
- `X-Content-Type-Options: nosniff`
- a sandboxing `Content-Security-Policy`
- `Cache-Control: no-store`

## Fraud engine

Rules are plain code with written reasons and evidence. They run on the server (`server/src/fraud/`, `server/src/verification/`) and, for challenge content, in `shared/challenge-risk.ts`, which both the server and the demo admin scan use.

**Companies and challenges**
- duplicate postings: ≥ 70 % title/summary overlap, same company
- external payment requests: fees, wire services, crypto, upfront deposits, off-platform contact
- misleading offers: "guaranteed job", "no interview"
- excessive unpaid workload: unpaid with an effort cap above 8 h; above 16 h is high risk
- inconsistent effort caps
- hiring challenges with no vacancy
- duplicate or impersonating registrations
- suspicious email domains
- reused documents
- repeated complaints: ≥ 3 **distinct** reporters with open reports

**Engineers and evidence**
- PR not opened by the connected account
- the same PR or Figma file claimed by several accounts, or reused across challenges
- identical submission text
- ≥ 3 inaccessible references in 24 h
- ≥ 8 evidence checks in 10 minutes (automation pattern)
- an OAuth account already linked to another user

**Human review**
- Flags are deduplicated per rule and subject. Statuses: open → investigating → confirmed / dismissed. Confirming or dismissing requires a note.
- A dismissed flag stays dismissed if the rule fires again.
- **Flags never suspend, block or ban anyone automatically.** Any enforcement is a separate human decision.
- Flagged users see their own flags under *Live account* and can appeal. An appeal reopens confirmed flags for investigation.
- Abuse reports: any signed-in user, rate-limited to 10 per 10 minutes.
