import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import multipart from '@fastify/multipart'
import { ZodError } from 'zod'
import type { Ctx } from './context.js'
import { HttpError } from './lib/http.js'
import { authRoutes } from './auth/routes.js'
import { matchingRoutes } from './ai/routes.js'
import { integrationRoutes } from './integrations/routes.js'
import { verificationRoutes } from './verification/routes.js'
import { adminRoutes } from './admin/routes.js'
import { PROVIDER_MAP, PROVIDERS } from './integrations/providers.js'

export const CSRF_HEADER = 'x-pow-csrf'

export async function buildApp(ctx: Ctx, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'] }
      : false,
    bodyLimit: 512 * 1024,
    trustProxy: true,
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' })
  await app.register(multipart, { limits: { fileSize: ctx.config.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 } })

  // CSRF: state-changing requests must come from the app origin and carry a custom header (forces CORS preflight cross-site).
  app.addHook('onRequest', async (req) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return
    const origin = req.headers.origin
    if (origin && !ctx.config.allowedOrigins.has(origin)) throw new HttpError(403, 'Cross-origin request blocked', 'csrf')
    if (req.headers[CSRF_HEADER] !== '1') throw new HttpError(403, 'Missing CSRF header', 'csrf')
  })

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('X-Frame-Options', 'DENY')
    return payload
  })

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.statusCode).send({ error: err.code, message: err.message })
    if (err instanceof ZodError) return reply.status(400).send({ error: 'validation', message: err.issues[0]?.message ?? 'Invalid input' })
    const status = (err as { statusCode?: number }).statusCode
    if (status && status < 500) return reply.status(status).send({ error: 'request_error', message: (err as Error).message })
    req.log.error({ err: (err as Error).message }, 'unhandled error')
    return reply.status(500).send({ error: 'internal', message: 'Unexpected server error' })
  })

  app.get('/api/health', async () => ({
    ok: true,
    mode: 'live',
    database: ctx.db.kind,
    ai: {
      embeddings: Boolean(ctx.embedder),
      embeddingModel: ctx.embedder?.model ?? null,
      explanations: Boolean(ctx.textModel) && ctx.config.AI_LLM_EXPLANATIONS,
      explanationModel: ctx.textModel?.model ?? null,
    },
    integrations: Object.fromEntries(PROVIDERS.map((p) => [p, { configured: Boolean(PROVIDER_MAP[p].credentials(ctx)), scopes: PROVIDER_MAP[p].scopes(ctx) }])),
    github: { serverToken: Boolean(ctx.config.GITHUB_TOKEN) },
    businessRegistry: { adapters: [] as string[], note: 'No official business registry adapter is configured.' },
  }))

  await authRoutes(app, ctx)
  await matchingRoutes(app, ctx)
  await integrationRoutes(app, ctx)
  await verificationRoutes(app, ctx)
  await adminRoutes(app, ctx)
  return app
}
