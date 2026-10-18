import type { Ctx } from '../context'
import { fetchJson } from '../lib/http'

export type ProviderId = 'github' | 'figma' | 'linkedin'
export const PROVIDERS: ProviderId[] = ['github', 'figma', 'linkedin']

export interface TokenSet {
  accessToken: string
  refreshToken?: string
  expiresIn?: number
  scope?: string
}

export interface ProviderIdentity {
  providerUserId: string
  username: string | null
  displayName: string | null
  profileUrl: string | null
  metadata: Record<string, unknown>
}

export class ProviderAuthError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

export interface OAuthProvider {
  id: ProviderId
  label: string
  pkce: boolean
  scopes(ctx: Ctx): string
  credentials(ctx: Ctx): { clientId: string; clientSecret: string } | null
  authorizeUrl(ctx: Ctx, p: { state: string; redirectUri: string; codeChallenge?: string }): string
  exchangeCode(ctx: Ctx, p: { code: string; redirectUri: string; codeVerifier?: string }): Promise<TokenSet>
  identity(ctx: Ctx, accessToken: string): Promise<ProviderIdentity>
  refresh?(ctx: Ctx, refreshToken: string): Promise<TokenSet>
  revoke?(ctx: Ctx, accessToken: string): Promise<void>
}

const UA = 'SkillBridge-AI/1.0'
export const githubHeaders = (token?: string) => ({
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': UA,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
})

function form(body: Record<string, string | undefined>) {
  return new URLSearchParams(Object.entries(body).filter((e): e is [string, string] => e[1] !== undefined)).toString()
}

function basic(id: string, secret: string) {
  return `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`
}

function assertAuthOk(status: number, what: string) {
  if (status === 401 || status === 403) throw new ProviderAuthError(`${what}: authorization rejected (${status})`, status)
  if (status >= 400) throw new Error(`${what} failed (${status})`)
}

export const github: OAuthProvider = {
  id: 'github',
  label: 'GitHub',
  pkce: true,
  scopes: (ctx) => ctx.config.GITHUB_OAUTH_SCOPES,
  credentials: (ctx) => (ctx.config.GITHUB_CLIENT_ID && ctx.config.GITHUB_CLIENT_SECRET ? { clientId: ctx.config.GITHUB_CLIENT_ID, clientSecret: ctx.config.GITHUB_CLIENT_SECRET } : null),
  authorizeUrl(ctx, p) {
    const q = new URLSearchParams({ client_id: ctx.config.GITHUB_CLIENT_ID!, redirect_uri: p.redirectUri, scope: this.scopes(ctx), state: p.state, allow_signup: 'false' })
    if (p.codeChallenge) {
      q.set('code_challenge', p.codeChallenge)
      q.set('code_challenge_method', 'S256')
    }
    return `https://github.com/login/oauth/authorize?${q}`
  },
  async exchangeCode(ctx, p) {
    const c = this.credentials(ctx)!
    const res = await fetchJson<{ access_token?: string; scope?: string; error?: string; error_description?: string }>(ctx.fetch, 'https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: form({ client_id: c.clientId, client_secret: c.clientSecret, code: p.code, redirect_uri: p.redirectUri, code_verifier: p.codeVerifier }),
    })
    if (!res.data?.access_token) throw new ProviderAuthError(res.data?.error_description ?? 'GitHub did not return an access token', res.status)
    return { accessToken: res.data.access_token, scope: res.data.scope }
  },
  async identity(ctx, token) {
    const res = await fetchJson<{ id: number; login: string; name: string | null; html_url: string; public_repos: number; followers: number; created_at: string }>(
      ctx.fetch,
      'https://api.github.com/user',
      { headers: githubHeaders(token) },
    )
    assertAuthOk(res.status, 'GitHub /user')
    const u = res.data!
    return {
      providerUserId: String(u.id),
      username: u.login,
      displayName: u.name,
      profileUrl: u.html_url,
      metadata: { publicRepos: u.public_repos, followers: u.followers, accountCreatedAt: u.created_at },
    }
  },
  async revoke(ctx, token) {
    const c = this.credentials(ctx)
    if (!c) return
    await fetchJson(ctx.fetch, `https://api.github.com/applications/${encodeURIComponent(c.clientId)}/grant`, {
      method: 'DELETE',
      headers: { ...githubHeaders(), Authorization: basic(c.clientId, c.clientSecret), 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: token }),
    })
  },
}

export const figma: OAuthProvider = {
  id: 'figma',
  label: 'Figma',
  pkce: false,
  scopes: (ctx) => ctx.config.FIGMA_OAUTH_SCOPES,
  credentials: (ctx) => (ctx.config.FIGMA_CLIENT_ID && ctx.config.FIGMA_CLIENT_SECRET ? { clientId: ctx.config.FIGMA_CLIENT_ID, clientSecret: ctx.config.FIGMA_CLIENT_SECRET } : null),
  authorizeUrl(ctx, p) {
    const q = new URLSearchParams({ client_id: ctx.config.FIGMA_CLIENT_ID!, redirect_uri: p.redirectUri, scope: this.scopes(ctx), state: p.state, response_type: 'code' })
    return `https://www.figma.com/oauth?${q}`
  },
  async exchangeCode(ctx, p) {
    const c = this.credentials(ctx)!
    const res = await fetchJson<{ access_token?: string; refresh_token?: string; expires_in?: number; message?: string }>(ctx.fetch, 'https://api.figma.com/v1/oauth/token', {
      method: 'POST',
      headers: { Authorization: basic(c.clientId, c.clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ redirect_uri: p.redirectUri, code: p.code, grant_type: 'authorization_code' }),
    })
    if (!res.data?.access_token) throw new ProviderAuthError(res.data?.message ?? 'Figma did not return an access token', res.status)
    return { accessToken: res.data.access_token, refreshToken: res.data.refresh_token, expiresIn: res.data.expires_in, scope: this.scopes(ctx) }
  },
  async identity(ctx, token) {
    const res = await fetchJson<{ id: string; handle: string; email?: string }>(ctx.fetch, 'https://api.figma.com/v1/me', { headers: { Authorization: `Bearer ${token}` } })
    assertAuthOk(res.status, 'Figma /v1/me')
    const u = res.data!
    return { providerUserId: u.id, username: u.handle, displayName: u.handle, profileUrl: null, metadata: {} }
  },
  async refresh(ctx, refreshToken) {
    const c = this.credentials(ctx)!
    const res = await fetchJson<{ access_token?: string; expires_in?: number }>(ctx.fetch, 'https://api.figma.com/v1/oauth/refresh', {
      method: 'POST',
      headers: { Authorization: basic(c.clientId, c.clientSecret), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ refresh_token: refreshToken }),
    })
    if (!res.data?.access_token) throw new ProviderAuthError('Figma refresh failed', res.status)
    return { accessToken: res.data.access_token, refreshToken, expiresIn: res.data.expires_in }
  },
}

export const linkedin: OAuthProvider = {
  id: 'linkedin',
  label: 'LinkedIn',
  pkce: false,
  scopes: (ctx) => ctx.config.LINKEDIN_OAUTH_SCOPES,
  credentials: (ctx) => (ctx.config.LINKEDIN_CLIENT_ID && ctx.config.LINKEDIN_CLIENT_SECRET ? { clientId: ctx.config.LINKEDIN_CLIENT_ID, clientSecret: ctx.config.LINKEDIN_CLIENT_SECRET } : null),
  authorizeUrl(ctx, p) {
    const q = new URLSearchParams({ response_type: 'code', client_id: ctx.config.LINKEDIN_CLIENT_ID!, redirect_uri: p.redirectUri, state: p.state, scope: this.scopes(ctx) })
    return `https://www.linkedin.com/oauth/v2/authorization?${q}`
  },
  async exchangeCode(ctx, p) {
    const c = this.credentials(ctx)!
    const res = await fetchJson<{ access_token?: string; expires_in?: number; scope?: string; error_description?: string }>(ctx.fetch, 'https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ grant_type: 'authorization_code', code: p.code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: p.redirectUri }),
    })
    if (!res.data?.access_token) throw new ProviderAuthError(res.data?.error_description ?? 'LinkedIn did not return an access token', res.status)
    return { accessToken: res.data.access_token, expiresIn: res.data.expires_in, scope: res.data.scope }
  },
  async identity(ctx, token) {
    const res = await fetchJson<{ sub: string; name?: string; email?: string; email_verified?: boolean }>(ctx.fetch, 'https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    })
    assertAuthOk(res.status, 'LinkedIn /v2/userinfo')
    const u = res.data!
    // The OpenID Connect product does not expose a public profile URL; we never guess or scrape one.
    return { providerUserId: u.sub, username: null, displayName: u.name ?? null, profileUrl: null, metadata: { emailVerifiedByLinkedIn: u.email_verified ?? false, hasEmail: Boolean(u.email) } }
  },
  async revoke(ctx, token) {
    const c = this.credentials(ctx)
    if (!c) return
    await fetchJson(ctx.fetch, 'https://www.linkedin.com/oauth/v2/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ token, client_id: c.clientId, client_secret: c.clientSecret }),
    })
  },
}

export const PROVIDER_MAP: Record<ProviderId, OAuthProvider> = { github, figma, linkedin }
