import type { Ctx } from '../context.js'
import { decrypt, encrypt } from '../lib/crypto.js'
import { audit } from '../lib/audit.js'
import { PROVIDER_MAP, ProviderAuthError, type ProviderId, type TokenSet } from './providers.js'

export interface ConnectedAccount {
  id: string
  user_id: string
  provider: ProviderId
  provider_user_id: string
  username: string | null
  display_name: string | null
  profile_url: string | null
  scopes: string
  status: 'connected' | 'expired' | 'revoked'
  metadata: Record<string, unknown>
  connected_at: string
  last_synced_at: string | null
}

export async function getAccount(ctx: Ctx, userId: string, provider: ProviderId) {
  const { rows } = await ctx.db.query<ConnectedAccount>('select * from connected_accounts where user_id = $1 and provider = $2', [userId, provider])
  return rows[0] ?? null
}

export async function storeTokens(ctx: Ctx, accountId: string, t: TokenSet) {
  const expires = t.expiresIn ? new Date(Date.now() + t.expiresIn * 1000).toISOString() : null
  await ctx.db.query(
    `insert into oauth_tokens (connected_account_id, access_token_enc, refresh_token_enc, expires_at, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (connected_account_id) do update set access_token_enc = excluded.access_token_enc,
       refresh_token_enc = coalesce(excluded.refresh_token_enc, oauth_tokens.refresh_token_enc), expires_at = excluded.expires_at, updated_at = now()`,
    [accountId, encrypt(t.accessToken, ctx.config.encryptionKey), t.refreshToken ? encrypt(t.refreshToken, ctx.config.encryptionKey) : null, expires],
  )
}

export async function markStatus(ctx: Ctx, account: ConnectedAccount, status: 'expired' | 'revoked', reason: string) {
  await ctx.db.query('update connected_accounts set status = $2 where id = $1', [account.id, status])
  await audit(ctx.db, { actorUserId: account.user_id, action: `integration.${status}`, subjectType: 'connected_account', subjectId: account.id, details: { provider: account.provider, reason } })
}

/** Returns a usable access token, refreshing when possible. Marks the account expired/revoked otherwise. */
export async function accessTokenFor(ctx: Ctx, account: ConnectedAccount): Promise<string | null> {
  if (account.status !== 'connected') return null
  const { rows } = await ctx.db.query<{ access_token_enc: string; refresh_token_enc: string | null; expires_at: string | null }>(
    'select access_token_enc, refresh_token_enc, expires_at from oauth_tokens where connected_account_id = $1',
    [account.id],
  )
  const row = rows[0]
  if (!row) {
    await markStatus(ctx, account, 'revoked', 'token missing')
    return null
  }
  let access: string
  try {
    access = decrypt(row.access_token_enc, ctx.config.encryptionKey)
  } catch {
    await markStatus(ctx, account, 'expired', 'token could not be decrypted (encryption key rotated)')
    return null
  }
  const expired = row.expires_at && new Date(row.expires_at).getTime() < Date.now() + 60_000
  if (!expired) return access
  const provider = PROVIDER_MAP[account.provider]
  if (row.refresh_token_enc && provider.refresh) {
    try {
      const t = await provider.refresh(ctx, decrypt(row.refresh_token_enc, ctx.config.encryptionKey))
      await storeTokens(ctx, account.id, t)
      return t.accessToken
    } catch (e) {
      await markStatus(ctx, account, e instanceof ProviderAuthError ? 'revoked' : 'expired', 'refresh failed')
      return null
    }
  }
  await markStatus(ctx, account, 'expired', 'access token expired')
  return null
}
