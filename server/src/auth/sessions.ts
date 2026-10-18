import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../context.js'
import { randomToken, sha256 } from '../lib/crypto.js'
import { forbidden, unauthorized } from '../lib/http.js'

export const SESSION_COOKIE = 'pow_session'

export type Role = 'engineer' | 'company' | 'admin'
export interface SessionUser {
  id: string
  email: string
  name: string
  role: Role
}

export async function createSession(ctx: Ctx, reply: FastifyReply, userId: string) {
  const token = randomToken(32)
  const expires = new Date(Date.now() + ctx.config.SESSION_TTL_HOURS * 3_600_000)
  await ctx.db.query('insert into sessions (id_hash, user_id, expires_at) values ($1, $2, $3)', [sha256(token), userId, expires.toISOString()])
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: ctx.config.secureCookies,
    path: '/',
    expires,
  })
}

export async function destroySession(ctx: Ctx, req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[SESSION_COOKIE]
  if (token) await ctx.db.query('delete from sessions where id_hash = $1', [sha256(token)])
  reply.clearCookie(SESSION_COOKIE, { path: '/' })
}

export async function loadSessionUser(ctx: Ctx, req: FastifyRequest): Promise<SessionUser | null> {
  const token = req.cookies[SESSION_COOKIE]
  if (!token) return null
  const { rows } = await ctx.db.query<SessionUser>(
    `select u.id, u.email, u.name, u.role from sessions s join users u on u.id = s.user_id
     where s.id_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  )
  return rows[0] ?? null
}

export async function requireUser(ctx: Ctx, req: FastifyRequest): Promise<SessionUser> {
  const user = await loadSessionUser(ctx, req)
  if (!user) throw unauthorized()
  return user
}

export async function requireRole(ctx: Ctx, req: FastifyRequest, roles: Role[]): Promise<SessionUser> {
  const user = await requireUser(ctx, req)
  if (!roles.includes(user.role)) throw forbidden(`This action requires one of: ${roles.join(', ')}`)
  return user
}
