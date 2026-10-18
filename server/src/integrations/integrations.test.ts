// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { csrf, makeApp, signUp, type Route } from '../test-utils.js'

const GH_ENV = { GITHUB_CLIENT_ID: 'gh-client', GITHUB_CLIENT_SECRET: 'gh-secret' }
const FIGMA_ENV = { FIGMA_CLIENT_ID: 'fg-client', FIGMA_CLIENT_SECRET: 'fg-secret' }
const LI_ENV = { LINKEDIN_CLIENT_ID: 'li-client', LINKEDIN_CLIENT_SECRET: 'li-secret' }

const githubRoutes = (opts: { userStatus?: number; prAuthorId?: number; prStatus?: number; rateLimited?: boolean } = {}): Route[] => [
  (u) => (u.href === 'https://github.com/login/oauth/access_token' ? { body: { access_token: 'gho_SECRET_TOKEN', scope: 'read:user' } } : undefined),
  (u) => (u.href === 'https://api.github.com/user' ? { status: opts.userStatus ?? 200, body: { id: 42, login: 'octo', name: 'Octo Cat', html_url: 'https://github.com/octo', public_repos: 3, followers: 1, created_at: '2020-01-01T00:00:00Z' } } : undefined),
  (u) => (u.pathname === '/user/repos' ? { body: [{ full_name: 'octo/api', html_url: 'https://github.com/octo/api', language: 'Java', stargazers_count: 2, fork: false, pushed_at: '2026-01-01T00:00:00Z', private: false }] } : undefined),
  (u) => (u.pathname === '/search/issues' ? { body: { items: [{ title: 'Fix N+1', html_url: 'https://github.com/acme/api/pull/7', state: 'closed', created_at: '2026-01-01T00:00:00Z', repository_url: 'https://api.github.com/repos/acme/api', pull_request: { merged_at: '2026-01-02T00:00:00Z' } }] } } : undefined),
  (u) => (u.pathname === '/search/commits' ? { body: { items: [] }, headers: { 'x-ratelimit-remaining': '29' } } : undefined),
  (u) =>
    u.pathname === '/repos/acme/api/pulls/7'
      ? opts.rateLimited
        ? { status: 403, body: { message: 'rate limit' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) } }
        : { status: opts.prStatus ?? 200, body: { title: 'Fix N+1', state: 'closed', merged: true, merged_at: '2026-01-02T00:00:00Z', user: { login: opts.prAuthorId === 42 ? 'octo' : 'someone', id: opts.prAuthorId ?? 42 }, base: { repo: { full_name: 'acme/api', language: 'Java', private: false } } } }
      : undefined,
  (u) => (u.pathname === '/repos/acme/api/pulls/7/reviews' ? { body: [{ state: 'APPROVED' }, { state: 'COMMENTED' }] } : undefined),
  (u) => (u.pathname === '/repos/acme/api/pulls/7/commits' ? { body: [{ author: { id: 42 } }, { author: { id: 99 } }] } : undefined),
  (u, init) => (u.pathname.startsWith('/applications/') && init.method === 'DELETE' ? { status: 204 } : undefined),
]

async function connectGithub(app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string) {
  const start = await app.inject({ url: '/api/integrations/github/connect', headers: { cookie } })
  const location = new URL(start.headers.location as string)
  const state = location.searchParams.get('state')!
  return app.inject({ url: `/api/integrations/github/callback?code=abc&state=${state}`, headers: { cookie } })
}

describe('GitHub OAuth', () => {
  it('requires a session and redirects with state + PKCE to GitHub', async () => {
    const { app } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    expect((await app.inject({ url: '/api/integrations/github/connect' })).statusCode).toBe(401)
    const { cookie } = await signUp(app, 'e@example.com')
    const res = await app.inject({ url: '/api/integrations/github/connect', headers: { cookie } })
    expect(res.statusCode).toBe(302)
    const loc = new URL(res.headers.location as string)
    expect(loc.origin + loc.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(loc.searchParams.get('scope')).toBe('read:user')
    expect(loc.searchParams.get('state')).toHaveLength(43)
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256')
    expect(loc.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/integrations/github/callback')
  })

  it('rejects a forged or replayed state', async () => {
    const { app } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    const { cookie } = await signUp(app, 'e@example.com')
    const forged = await app.inject({ url: '/api/integrations/github/callback?code=abc&state=forged', headers: { cookie } })
    expect(forged.headers.location).toContain('error=invalid_state')
    const start = await app.inject({ url: '/api/integrations/github/connect', headers: { cookie } })
    const state = new URL(start.headers.location as string).searchParams.get('state')
    const first = await app.inject({ url: `/api/integrations/github/callback?code=abc&state=${state}`, headers: { cookie } })
    expect(first.headers.location).toContain('connected=github')
    const replay = await app.inject({ url: `/api/integrations/github/callback?code=abc&state=${state}`, headers: { cookie } })
    expect(replay.headers.location).toContain('error=invalid_state')
  })

  it('rejects a state issued to a different user', async () => {
    const { app } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    const a = await signUp(app, 'a@example.com')
    const b = await signUp(app, 'b@example.com')
    const start = await app.inject({ url: '/api/integrations/github/connect', headers: { cookie: a.cookie } })
    const state = new URL(start.headers.location as string).searchParams.get('state')
    const res = await app.inject({ url: `/api/integrations/github/callback?code=abc&state=${state}`, headers: { cookie: b.cookie } })
    expect(res.headers.location).toContain('error=invalid_state')
  })

  it('connects, stores the token encrypted and imports public contribution evidence', async () => {
    const { app, db } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    const { cookie } = await signUp(app, 'e@example.com')
    const cb = await connectGithub(app, cookie)
    expect(cb.headers.location).toBe('http://localhost:5173/integrations?connected=github')
    const list = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations
    const gh = list.find((i: { provider: string }) => i.provider === 'github')
    expect(gh.status).toBe('connected')
    expect(gh.account.username).toBe('octo')
    expect(gh.account.metadata.topLanguages[0]).toEqual({ language: 'Java', repositories: 1 })
    expect(gh.account.metadata.pullRequests[0].state).toBe('merged')
    expect(JSON.stringify(gh)).not.toContain('gho_SECRET_TOKEN')
    const { rows } = await db.query<{ access_token_enc: string }>('select access_token_enc from oauth_tokens')
    expect(rows[0].access_token_enc).toMatch(/^v1\./)
    expect(rows[0].access_token_enc).not.toContain('gho_SECRET_TOKEN')
    const audit = await db.query<{ details: string }>("select details::text from audit_logs where action like 'integration.%'")
    expect(audit.rows.map((r) => r.details).join()).not.toContain('gho_SECRET_TOKEN')
  })

  it('blocks linking a GitHub account already linked to another user and raises a flag', async () => {
    const { app, db } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    await connectGithub(app, (await signUp(app, 'a@example.com')).cookie)
    const res = await connectGithub(app, (await signUp(app, 'b@example.com')).cookie)
    expect(res.headers.location).toContain('error=account_already_linked')
    const flags = await db.query<{ rule: string }>('select rule from fraud_flags')
    expect(flags.rows.map((r) => r.rule)).toContain('duplicate-account-link')
  })

  it('marks the account revoked when GitHub rejects the token, and disconnect revokes the grant', async () => {
    const routes = githubRoutes()
    const { app, ctx } = await makeApp({ env: GH_ENV, routes })
    const { cookie } = await signUp(app, 'e@example.com')
    await connectGithub(app, cookie)
    ;(ctx.fetch as unknown as { calls: unknown[] }).calls.length = 0
    routes.unshift((u) => (u.pathname === '/user/repos' ? { status: 401, body: { message: 'Bad credentials' } } : undefined))
    const sync = await app.inject({ method: 'POST', url: '/api/integrations/github/sync', headers: { ...csrf, cookie }, payload: {} })
    expect(sync.json().error).toBe('authorization_revoked')
    const gh = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'github')
    expect(gh.status).toBe('revoked')
    await app.inject({ method: 'POST', url: '/api/integrations/github/disconnect', headers: { ...csrf, cookie }, payload: {} })
    const after = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'github')
    expect(after.status).toBe('disconnected')
  })
})

describe('GitHub pull request verification', () => {
  const verify = (app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string, body: object) => app.inject({ method: 'POST', url: '/api/verification/github-pr', headers: { ...csrf, cookie }, payload: body })

  it('rejects non-PR and non-GitHub URLs without making requests (SSRF guard)', async () => {
    const { app, ctx } = await makeApp({ env: GH_ENV, routes: githubRoutes() })
    const { cookie } = await signUp(app, 'e@example.com')
    for (const url of ['https://github.com/acme/api', 'https://evil.example/acme/api/pull/7', 'http://169.254.169.254/latest/meta-data', 'https://github.com.evil.io/acme/api/pull/1']) {
      expect((await verify(app, cookie, { url })).statusCode).toBe(400)
    }
    expect((ctx.fetch as unknown as { calls: unknown[] }).calls).toHaveLength(0)
  })

  it('confirms a PR opened by the connected account, with merge, review and commit data', async () => {
    const { app } = await makeApp({ env: GH_ENV, routes: githubRoutes({ prAuthorId: 42 }) })
    const { cookie } = await signUp(app, 'e@example.com')
    await connectGithub(app, cookie)
    const r = (await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7', expectedRepoUrl: 'https://github.com/acme/api', challengeRef: 'ch-1' })).json()
    expect(r).toMatchObject({ accessible: true, authorship: 'opened-by-connected-account', merged: true, repoMatchesChallenge: true, tokenUsed: 'your-github-oauth-token' })
    expect(r.reviews).toEqual({ approved: 1, changesRequested: 0, commented: 1 })
    expect(r.commits).toEqual({ total: 2, byConnectedAccount: 1 })
    expect(r.statements.join(' ')).toMatch(/not proof of authorship/)
  })

  it('never claims authorship without a connected account', async () => {
    const { app } = await makeApp({ routes: githubRoutes({ prAuthorId: 42 }) })
    const { cookie } = await signUp(app, 'e@example.com')
    const r = (await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7' })).json()
    expect(r.authorship).toBe('unverified-no-connected-account')
    expect(r.tokenUsed).toBe('unauthenticated')
  })

  it('flags a PR authored by a different account and reused evidence', async () => {
    const { app, db } = await makeApp({ env: GH_ENV, routes: githubRoutes({ prAuthorId: 7 }) })
    const { cookie } = await signUp(app, 'e@example.com')
    await connectGithub(app, cookie)
    const r = (await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7', challengeRef: 'ch-1' })).json()
    expect(r.authorship).toBe('author-mismatch')
    await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7', challengeRef: 'ch-2' })
    const other = await signUp(app, 'other@example.com')
    await verify(app, other.cookie, { url: 'https://github.com/acme/api/pull/7', challengeRef: 'ch-3' })
    const rules = (await db.query<{ rule: string }>('select rule from fraud_flags')).rows.map((x) => x.rule)
    expect(rules).toEqual(expect.arrayContaining(['claimed-pr-not-by-connected-account', 'evidence-claimed-by-multiple-users']))
  })

  it('reports private or missing PRs as inaccessible instead of guessing', async () => {
    const { app } = await makeApp({ routes: githubRoutes({ prStatus: 404 }) })
    const { cookie } = await signUp(app, 'e@example.com')
    const r = (await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7' })).json()
    expect(r).toMatchObject({ accessible: false, authorship: 'unknown-inaccessible', author: null })
    expect(r.accessNote).toMatch(/private/)
  })

  it('surfaces GitHub rate limiting as a 503 with retry information', async () => {
    const { app } = await makeApp({ routes: githubRoutes({ rateLimited: true }) })
    const { cookie } = await signUp(app, 'e@example.com')
    const res = await verify(app, cookie, { url: 'https://github.com/acme/api/pull/7' })
    expect(res.statusCode).toBe(503)
    expect(res.json().error).toBe('github_rate_limited')
  })
})

const figmaRoutes = (opts: { metaStatus?: number; refreshFails?: boolean; myVersions?: number } = {}): Route[] => [
  (u) => (u.href === 'https://api.figma.com/v1/oauth/token' ? { body: { access_token: 'figd_SECRET', refresh_token: 'figr_SECRET', expires_in: 3600 } } : undefined),
  (u) => (u.href === 'https://api.figma.com/v1/oauth/refresh' ? (opts.refreshFails ? { status: 400, body: { message: 'invalid_grant' } } : { body: { access_token: 'figd_NEW', expires_in: 3600 } }) : undefined),
  (u) => (u.href === 'https://api.figma.com/v1/me' ? { body: { id: 'fig-user-1', handle: 'designer' } } : undefined),
  (u) => (u.pathname === '/v1/files/AbCdEfGhIjKlMn/meta' ? { status: opts.metaStatus ?? 200, body: { file: { name: 'Dashboard v2', last_touched_at: '2026-10-01T00:00:00Z', creator: { id: 'someone-else' } } } } : undefined),
  (u) =>
    u.pathname === '/v1/files/AbCdEfGhIjKlMn/versions'
      ? { body: { versions: [...Array(opts.myVersions ?? 2)].map((_, i) => ({ id: `v${i}`, created_at: '2026-10-01T00:00:00Z', user: { id: 'fig-user-1' } })).concat([{ id: 'vx', created_at: '2026-09-01T00:00:00Z', user: { id: 'someone-else' } }]) } }
      : undefined,
]

async function connectFigma(app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string) {
  const start = await app.inject({ url: '/api/integrations/figma/connect', headers: { cookie } })
  const loc = new URL(start.headers.location as string)
  expect(loc.origin).toBe('https://www.figma.com')
  return app.inject({ url: `/api/integrations/figma/callback?code=abc&state=${loc.searchParams.get('state')}`, headers: { cookie } })
}

describe('Figma integration', () => {
  const check = (app: Awaited<ReturnType<typeof makeApp>>['app'], cookie: string, url: string) => app.inject({ method: 'POST', url: '/api/verification/figma-file', headers: { ...csrf, cookie }, payload: { url } })

  it('does not check files until Figma is connected', async () => {
    const { app } = await makeApp({ env: FIGMA_ENV, routes: figmaRoutes() })
    const { cookie } = await signUp(app, 'd@example.com')
    const r = (await check(app, cookie, 'https://www.figma.com/design/AbCdEfGhIjKlMn/Dashboard')).json()
    expect(r.authorship).toBe('figma-not-connected')
  })

  it('reads accessible file metadata and reports versions by the connected account as partial evidence only', async () => {
    const { app } = await makeApp({ env: FIGMA_ENV, routes: figmaRoutes({ myVersions: 2 }) })
    const { cookie } = await signUp(app, 'd@example.com')
    expect((await connectFigma(app, cookie)).headers.location).toContain('connected=figma')
    const r = (await check(app, cookie, 'https://www.figma.com/design/AbCdEfGhIjKlMn/Dashboard?node-id=1')).json()
    expect(r).toMatchObject({ accessible: true, fileName: 'Dashboard v2', versionCount: 3, contributorVersions: 2, authorship: 'connected-account-saved-versions' })
    expect(r.statements.join(' ')).toMatch(/does not prove/)
  })

  it('labels authorship unverified when the connected account saved no versions', async () => {
    const { app } = await makeApp({ env: FIGMA_ENV, routes: figmaRoutes({ myVersions: 0 }) })
    const { cookie } = await signUp(app, 'd@example.com')
    await connectFigma(app, cookie)
    expect((await check(app, cookie, 'https://www.figma.com/file/AbCdEfGhIjKlMn/x')).json().authorship).toBe('unverified-authorship')
  })

  it('handles inaccessible files and invalid references', async () => {
    const { app } = await makeApp({ env: FIGMA_ENV, routes: figmaRoutes({ metaStatus: 403 }) })
    const { cookie } = await signUp(app, 'd@example.com')
    await connectFigma(app, cookie)
    expect((await check(app, cookie, 'https://www.figma.com/design/AbCdEfGhIjKlMn/x')).json()).toMatchObject({ accessible: false, authorship: 'unknown-inaccessible' })
    expect((await check(app, cookie, 'https://www.figma.com/community/plugin/123')).statusCode).toBe(400)
  })

  it('marks the connection revoked when token refresh is rejected', async () => {
    const { app, db } = await makeApp({ env: FIGMA_ENV, routes: figmaRoutes({ refreshFails: true }) })
    const { cookie } = await signUp(app, 'd@example.com')
    await connectFigma(app, cookie)
    await db.query("update oauth_tokens set expires_at = now() - interval '1 hour'")
    const fig = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'figma')
    expect(fig.status).toBe('revoked')
  })
})

describe('LinkedIn integration', () => {
  it('is reported unavailable without credentials and never simulates a connection', async () => {
    const { app } = await makeApp()
    const { cookie } = await signUp(app, 'l@example.com')
    const li = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'linkedin')
    expect(li).toMatchObject({ configured: false, status: 'unavailable', account: null })
    expect((await app.inject({ url: '/api/integrations/linkedin/connect', headers: { cookie } })).statusCode).toBe(503)
  })

  it('stores manually entered profile URLs as unverified and validates their format', async () => {
    const { app } = await makeApp()
    const { cookie } = await signUp(app, 'l@example.com')
    expect((await app.inject({ method: 'PUT', url: '/api/integrations/linkedin/manual-url', headers: { ...csrf, cookie }, payload: { url: 'https://evil.example/in/me' } })).statusCode).toBe(400)
    const ok = await app.inject({ method: 'PUT', url: '/api/integrations/linkedin/manual-url', headers: { ...csrf, cookie }, payload: { url: 'https://www.linkedin.com/in/jane-doe' } })
    expect(ok.json()).toEqual({ ok: true, verified: false })
    const li = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'linkedin')
    expect(li.manualUrl.url).toBe('https://www.linkedin.com/in/jane-doe')
    expect(li.status).toBe('unavailable')
  })

  it('connects via OpenID Connect, exposes only permitted identity data, and expires after the token lifetime', async () => {
    const routes: Route[] = [
      (u) => (u.href === 'https://www.linkedin.com/oauth/v2/accessToken' ? { body: { access_token: 'li_SECRET', expires_in: 5184000, scope: 'openid profile email' } } : undefined),
      (u) => (u.href === 'https://api.linkedin.com/v2/userinfo' ? { body: { sub: 'abc123', name: 'Jane Doe', email: 'jane@example.com', email_verified: true } } : undefined),
    ]
    const { app, db } = await makeApp({ env: LI_ENV, routes })
    const { cookie } = await signUp(app, 'l@example.com')
    const start = await app.inject({ url: '/api/integrations/linkedin/connect', headers: { cookie } })
    const loc = new URL(start.headers.location as string)
    expect(loc.searchParams.get('scope')).toBe('openid profile email')
    await app.inject({ url: `/api/integrations/linkedin/callback?code=x&state=${loc.searchParams.get('state')}`, headers: { cookie } })
    let li = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'linkedin')
    expect(li.status).toBe('connected')
    expect(li.account).toMatchObject({ displayName: 'Jane Doe', profileUrl: null })
    expect(li.account.metadata.emailVerifiedByLinkedIn).toBe(true)
    await db.query("update oauth_tokens set expires_at = now() - interval '1 day'")
    li = (await app.inject({ url: '/api/integrations', headers: { cookie } })).json().integrations.find((i: { provider: string }) => i.provider === 'linkedin')
    expect(li.status).toBe('expired')
  })

  it('handles a user declining consent', async () => {
    const { app } = await makeApp({ env: LI_ENV })
    const { cookie } = await signUp(app, 'l@example.com')
    const start = await app.inject({ url: '/api/integrations/linkedin/connect', headers: { cookie } })
    const state = new URL(start.headers.location as string).searchParams.get('state')
    const res = await app.inject({ url: `/api/integrations/linkedin/callback?error=user_cancelled_authorize&state=${state}`, headers: { cookie } })
    expect(res.headers.location).toContain('error=user_cancelled_authorize')
  })
})
