# Real integrations

All OAuth flows share one implementation: `server/src/integrations/routes.ts` handles state and PKCE, the callback and disconnect, and `tokens.ts` handles encrypted storage, refresh and expiry. Each provider is a small adapter in `providers.ts`.

Flow: the browser navigates to `/api/integrations/:provider/connect`. The server stores a hashed, single-use, 10-minute `state` (with an encrypted PKCE verifier where supported), bound to the signed-in user, and redirects to the provider. The provider redirects back to `/api/integrations/:provider/callback`. The server checks the state belongs to the same user and is unused, exchanges the code, fetches the identity, stores tokens encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`), and audits the event.

Tokens never reach the browser or the logs. A provider account already linked to another SkillBridge user cannot be linked again, and the attempt raises a `duplicate-account-link` flag.

## GitHub

- **Create:** GitHub → Settings → Developer settings → OAuth Apps.
  - Homepage URL: `http://localhost:5173`
  - Authorization callback URL: `http://localhost:5173/api/integrations/github/callback`
- **Env:** `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`.
- **Scope:** `read:user` only (default). That is enough to identify the account and read public repos, PRs and commits. Add `repo` through `GITHUB_OAUTH_SCOPES` only if you need to verify PRs in private repositories, and tell users why.
- **PKCE:** S256 is sent.
- **Imported on connect / refresh:**
  - public non-fork repos and their languages, stored as `github-repository-language` skill evidence
  - the 15 most recent PRs authored by the user (search API)
  - the 10 most recent commits
- **Disconnect:** deletes tokens and evidence, and calls `DELETE /applications/{client_id}/grant` to revoke the grant on GitHub.
- **Revocation detection:** a 401 during sync marks the connection `revoked`.

### Pull-request verification (`POST /api/verification/github-pr`)

1. Strict URL parse: `https://github.com/{owner}/{repo}/pull/{n}` only. Nothing else is fetched; only `api.github.com` paths built from the parsed parts are requested (SSRF guard).
2. Token used:
   - the engineer's OAuth token if connected;
   - else `GITHUB_TOKEN` (optional server token);
   - else unauthenticated (60 requests/hour).
3. Recorded fields:
   - accessibility (a 404 is reported as "private or missing", never guessed)
   - author, state and merge time
   - review counts
   - commit count and how many commits are by the connected account
   - whether the repository matches the challenge's reference repo
4. Authorship:
   - `opened-by-connected-account` only when the PR author id equals the OAuth-connected account id;
   - `author-mismatch` raises a medium flag (it could be a team PR, so a human reviews it);
   - `unverified-no-connected-account` when the engineer has no connected GitHub account.
5. Stored in `github_contributions` with a timestamp, and attached to the submission for the reviewer.
6. Rate limiting is surfaced as `503 github_rate_limited` with the reset time.

**What this does not prove:** a username match alone is not authorship, and a merged PR does not mean the work meets the company's requirements. Both statements are shown to reviewers, and review remains mandatory.

## Figma

- **Create:** figma.com/developers → My apps → Create app → OAuth.
  - Callback: `http://localhost:5173/api/integrations/figma/callback`
- **Env:** `FIGMA_CLIENT_ID`, `FIGMA_CLIENT_SECRET`.
- **Scopes (default):** `current_user:read file_metadata:read file_versions:read`. Figma's newer granular scopes; older apps that use `files:read` can set `FIGMA_OAUTH_SCOPES`.
- **Tokens:** expire; refresh tokens are used automatically. A rejected refresh marks the connection `revoked`.
- **File evidence (`POST /api/verification/figma-file`):** accepts `figma.com/(file|design|proto|board)/{key}` and reads `/v1/files/{key}/meta` and `/v1/files/{key}/versions` with the engineer's own token.
- **Authorship:**
  - `connected-account-saved-versions` when named versions were saved by the connected account, which is shown as **partial** evidence;
  - `unverified-authorship` otherwise.

  Access to a file is never treated as authorship.

## LinkedIn

- **Create:** linkedin.com/developers → Create app, then request the **"Sign In with LinkedIn using OpenID Connect"** product.
  - Redirect URL: `http://localhost:5173/api/integrations/linkedin/callback`
- **Env:** `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`.
- **Scopes:** `openid profile email`, the only ones this product grants. We read `/v2/userinfo` (name, email, `email_verified`).
- **What we do not do:** we do not request partner-only scopes, scrape profiles, or guess a profile URL. OpenID Connect does not provide the public profile URL.
- **Manual URL:** users can enter `linkedin.com/in/...`. It is stored separately and always shown as **"Provided · not verified"**.
- **Expiry:** tokens last about 60 days with no refresh, and then show **Authorization expired**.
- **UI states:** connected and authenticated · URL provided but not verified · connection unavailable (not configured) · authorization expired · revoked · disconnected.

## Without credentials

Each provider shows **Connection unavailable**, naming the missing environment variable. No connection is ever simulated in live mode.
