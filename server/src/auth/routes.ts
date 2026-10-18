import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Ctx } from '../context.js'
import { hashPassword, verifyPassword } from '../lib/crypto.js'
import { badRequest, conflict, unauthorized } from '../lib/http.js'
import { audit } from '../lib/audit.js'
import { createSession, destroySession, loadSessionUser, type Role } from './sessions.js'

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().max(254),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  role: z.enum(['engineer', 'company']),
})
const loginSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) })

export async function authRoutes(app: FastifyInstance, ctx: Ctx) {
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

  app.post('/api/auth/register', strict, async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const { name, email, password, role } = parsed.data
    const existing = await ctx.db.query('select 1 from users where lower(email) = lower($1)', [email])
    if (existing.rows.length) throw conflict('An account with this email already exists', 'email_taken')
    // Admin rights are granted only to addresses configured server-side, never chosen by the client.
    const finalRole: Role = ctx.config.adminEmails.has(email.toLowerCase()) ? 'admin' : role
    const { rows } = await ctx.db.query<{ id: string }>(
      'insert into users (email, name, password_hash, role) values ($1, $2, $3, $4) returning id',
      [email, name, await hashPassword(password), finalRole],
    )
    await createSession(ctx, reply, rows[0].id)
    await audit(ctx.db, { actorUserId: rows[0].id, action: 'auth.register', subjectType: 'user', subjectId: rows[0].id, details: { role: finalRole } })
    return { user: { id: rows[0].id, email, name, role: finalRole } }
  })

  app.post('/api/auth/login', strict, async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest('Enter your email and password', 'validation')
    const { rows } = await ctx.db.query<{ id: string; email: string; name: string; role: Role; password_hash: string }>(
      'select id, email, name, role, password_hash from users where lower(email) = lower($1)',
      [parsed.data.email],
    )
    const user = rows[0]
    if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
      await audit(ctx.db, { action: 'auth.login_failed', details: { email: parsed.data.email.toLowerCase() } })
      throw unauthorized('Incorrect email or password', 'bad_credentials')
    }
    await createSession(ctx, reply, user.id)
    await audit(ctx.db, { actorUserId: user.id, action: 'auth.login', subjectType: 'user', subjectId: user.id })
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role } }
  })

  app.post('/api/auth/logout', async (req, reply) => {
    await destroySession(ctx, req, reply)
    return { ok: true }
  })

  app.get('/api/auth/me', async (req) => ({ user: await loadSessionUser(ctx, req) }))
}
