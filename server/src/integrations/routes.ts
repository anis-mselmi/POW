import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import type { Ctx } from '../context.js'
import { requireUser } from '../auth/sessions.js'
import { decrypt, encrypt, pkcePair, randomToken, sha256 } from '../lib/crypto.js'
import { audit } from '../lib/audit.js'
import { badRequest, notFound, unavailable } from '../lib/http.js'
import { raiseFlag } from '../fraud/service.js'
import { PROVIDER_MAP, PROVIDERS, ProviderAuthError, type ProviderId } from './providers.js'
import { accessTokenFor, getAccount, markStatus, storeTokens, type ConnectedAccount } from './tokens.js'
import { syncGithub } from './sync.js'

const STATE_TTL_MS = 10 * 60_000
const providerParam = z.object({ provider: z.enum(['github', 'figma', 'linkedin']) })
const linkedinUrl = z
  .string()
  .trim()
  .max(200)
  .refine((v) => /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]{3,100}\/?$/.test(v), 'Use https://www.linkedin.com/in/your-name')

export type IntegrationStatus = 'connected' | 'expired' | 'revoked' | 'disconnected' | 'unavailable'

const redirectUri = (ctx: Ctx, provider: ProviderId) => `${ctx.config.APP_ORIGIN}/api/integrations/${provider}/callback`

function backToApp(ctx: Ctx, reply: FastifyReply, params: Record<string, string>) {
  return reply.redirect(`${ctx.config.APP_ORIGIN}/integrations?${new URLSearchParams(params)}`)
}

function publicAccount(a: ConnectedAccount | null) {
  if (!a) return null
  return { username: a.username, displayName: a.display_name, profileUrl: a.profile_url, scopes: a.scopes, connectedAt: a.connected_at, lastSyncedAt: a.last_synced_at, metadata: a.metadata }
}

export async function integrationRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/integrations', async (req) => {
    const user = await requireUser(ctx, req)
    const manual = await ctx.db.query<{ provider: string; url: string; updated_at: string }>('select provider, url, updated_at from manual_profile_links where user_id = $1', [user.id])
    const items = await Promise.all(
      PROVIDERS.map(async (id) => {
        const p = PROVIDER_MAP[id]
        const account = await getAccount(ctx, user.id, id)
        if (account?.status === 'connected') await accessTokenFor(ctx, account)
        const fresh = account ? await getAccount(ctx, user.id, id) : null
        const status: IntegrationStatus = !p.credentials(ctx) ? (fresh ? (fresh.status as IntegrationStatus) : 'unavailable') : fresh ? (fresh.status as IntegrationStatus) : 'disconnected'
        return {
          provider: id,
          label: p.label,
          configured: Boolean(p.credentials(ctx)),
          requestedScopes: p.scopes(ctx),
          status,
          account: publicAccount(fresh),
          manualUrl: manual.rows.find((m) => m.provider === id) ?? null,
        }
      }),
    )
    return { integrations: items }
  })

  app.get('/api/integrations/:provider/connect', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { provider } = providerParam.parse(req.params)
    const user = await requireUser(ctx, req)
    const p = PROVIDER_MAP[provider]
    if (!p.credentials(ctx)) throw unavailable(`${p.label} OAuth is not configured on this server`, 'provider_unconfigured')
    const state = randomToken(32)
    const pkce = p.pkce ? pkcePair() : null
    await ctx.db.query('delete from oauth_states where expires_at < now()')
    await ctx.db.query('insert into oauth_states (state_hash, user_id, provider, code_verifier_enc, expires_at) values ($1, $2, $3, $4, $5)', [
      sha256(state),
      user.id,
      provider,
      pkce ? encrypt(pkce.verifier, ctx.config.encryptionKey) : null,
      new Date(Date.now() + STATE_TTL_MS).toISOString(),
    ])
    await audit(ctx.db, { actorUserId: user.id, action: 'integration.connect_started', subjectType: 'user', subjectId: user.id, details: { provider } })
    return reply.redirect(p.authorizeUrl(ctx, { state, redirectUri: redirectUri(ctx, provider), codeChallenge: pkce?.challenge }))
  })

  app.get('/api/integrations/:provider/callback', async (req, reply) => {
    const { provider } = providerParam.parse(req.params)
    const q = z.object({ code: z.string().max(2000).optional(), state: z.string().max(200).optional(), error: z.string().max(200).optional() }).parse(req.query)
    const user = await requireUser(ctx, req)
    if (!q.state) return backToApp(ctx, reply, { error: 'missing_state', provider })
    const { rows } = await ctx.db.query<{ user_id: string; provider: string; code_verifier_enc: string | null; expires_at: string }>(
      'delete from oauth_states where state_hash = $1 returning user_id, provider, code_verifier_enc, expires_at',
      [sha256(q.state)],
    )
    const st = rows[0]
    if (!st || st.provider !== provider || st.user_id !== user.id || new Date(st.expires_at).getTime() < Date.now()) {
      await audit(ctx.db, { actorUserId: user.id, action: 'integration.invalid_state', details: { provider } })
      return backToApp(ctx, reply, { error: 'invalid_state', provider })
    }
    if (q.error || !q.code) return backToApp(ctx, reply, { error: q.error ?? 'access_denied', provider })
    const p = PROVIDER_MAP[provider]
    try {
      const tokens = await p.exchangeCode(ctx, {
        code: q.code,
        redirectUri: redirectUri(ctx, provider),
        codeVerifier: st.code_verifier_enc ? decrypt(st.code_verifier_enc, ctx.config.encryptionKey) : undefined,
      })
      const identity = await p.identity(ctx, tokens.accessToken)
      const other = await ctx.db.query<{ user_id: string }>('select user_id from connected_accounts where provider = $1 and provider_user_id = $2 and user_id <> $3', [
        provider,
        identity.providerUserId,
        user.id,
      ])
      if (other.rows.length) {
        await raiseFlag(ctx, {
          subjectType: 'user',
          subjectId: user.id,
          subjectUserId: user.id,
          rule: 'duplicate-account-link',
          risk: 'high',
          reason: `Tried to connect a ${p.label} account that is already linked to another POW user.`,
          evidence: { provider, providerUserId: identity.providerUserId },
        })
        return backToApp(ctx, reply, { error: 'account_already_linked', provider })
      }
      const { rows: acc } = await ctx.db.query<{ id: string }>(
        `insert into connected_accounts (user_id, provider, provider_user_id, username, display_name, profile_url, scopes, status, metadata, connected_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'connected', $8, now())
         on conflict (user_id, provider) do update set provider_user_id = excluded.provider_user_id, username = excluded.username,
           display_name = excluded.display_name, profile_url = excluded.profile_url, scopes = excluded.scopes, status = 'connected',
           metadata = excluded.metadata, connected_at = now()
         returning id`,
        [user.id, provider, identity.providerUserId, identity.username, identity.displayName, identity.profileUrl, tokens.scope ?? p.scopes(ctx), JSON.stringify(identity.metadata)],
      )
      await storeTokens(ctx, acc[0].id, tokens)
      await audit(ctx.db, { actorUserId: user.id, action: 'integration.connected', subjectType: 'connected_account', subjectId: acc[0].id, details: { provider, username: identity.username } })
      if (provider === 'github' && identity.username) {
        await syncGithub(ctx, user.id, identity.username, tokens.accessToken).catch(() => undefined)
      }
      return backToApp(ctx, reply, { connected: provider })
    } catch (e) {
      req.log.warn({ provider, err: e instanceof Error ? e.message : 'unknown' }, 'oauth callback failed')
      return backToApp(ctx, reply, { error: e instanceof ProviderAuthError ? 'authorization_failed' : 'provider_error', provider })
    }
  })

  app.post('/api/integrations/:provider/sync', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const { provider } = providerParam.parse(req.params)
    const user = await requireUser(ctx, req)
    const account = await getAccount(ctx, user.id, provider)
    if (!account) throw notFound(`${PROVIDER_MAP[provider].label} is not connected`)
    const token = await accessTokenFor(ctx, account)
    if (!token) throw badRequest('Authorization expired or revoked — reconnect the account', 'authorization_expired')
    try {
      if (provider === 'github') {
        await syncGithub(ctx, user.id, account.username!, token)
      } else {
        const identity = await PROVIDER_MAP[provider].identity(ctx, token)
        await ctx.db.query('update connected_accounts set display_name = $2, username = $3, last_synced_at = now() where id = $1', [account.id, identity.displayName, identity.username])
      }
    } catch (e) {
      if (e instanceof ProviderAuthError || (e as { revoked?: boolean }).revoked) {
        await markStatus(ctx, account, 'revoked', 'provider rejected token during sync')
        throw badRequest('The provider rejected the stored authorization — reconnect the account', 'authorization_revoked')
      }
      throw e
    }
    await audit(ctx.db, { actorUserId: user.id, action: 'integration.synced', subjectType: 'connected_account', subjectId: account.id, details: { provider } })
    return { account: publicAccount(await getAccount(ctx, user.id, provider)) }
  })

  app.post('/api/integrations/:provider/disconnect', async (req) => {
    const { provider } = providerParam.parse(req.params)
    const user = await requireUser(ctx, req)
    const account = await getAccount(ctx, user.id, provider)
    if (!account) return { ok: true }
    const token = await accessTokenFor(ctx, account).catch(() => null)
    if (token) await PROVIDER_MAP[provider].revoke?.(ctx, token).catch(() => undefined)
    await ctx.db.query('delete from connected_accounts where id = $1', [account.id])
    await ctx.db.query("delete from engineer_skill_evidence where user_id = $1 and source = 'github-repository-language' and $2 = 'github'", [user.id, provider])
    await audit(ctx.db, { actorUserId: user.id, action: 'integration.disconnected', subjectType: 'connected_account', subjectId: account.id, details: { provider } })
    return { ok: true }
  })

  app.put('/api/integrations/linkedin/manual-url', async (req) => {
    const user = await requireUser(ctx, req)
    const parsed = z.object({ url: linkedinUrl }).safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    await ctx.db.query(
      `insert into manual_profile_links (user_id, provider, url, updated_at) values ($1, 'linkedin', $2, now())
       on conflict (user_id, provider) do update set url = excluded.url, updated_at = now()`,
      [user.id, parsed.data.url],
    )
    await audit(ctx.db, { actorUserId: user.id, action: 'integration.manual_url_set', details: { provider: 'linkedin' } })
    return { ok: true, verified: false }
  })

  app.delete('/api/integrations/linkedin/manual-url', async (req) => {
    const user = await requireUser(ctx, req)
    await ctx.db.query("delete from manual_profile_links where user_id = $1 and provider = 'linkedin'", [user.id])
    return { ok: true }
  })
}
