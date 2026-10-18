import { z } from 'zod'

const bool = z.enum(['true', 'false']).transform((v) => v === 'true')

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('127.0.0.1'),
  APP_ORIGIN: z.string().url().optional(),
  ALLOWED_ORIGINS: z.string().default(''),
  VERCEL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
  VERCEL_BRANCH_URL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  UPLOAD_STORAGE: z.enum(['fs', 'db']).optional(),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default('server/.data/pglite'),
  UPLOAD_DIR: z.string().default('server/.data/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().optional(),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(72),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  ADMIN_EMAILS: z.string().default(''),

  GEMINI_API_KEY: z.string().optional(),
  AI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  AI_EMBEDDING_DIM: z.coerce.number().int().default(768),
  AI_EXPLAIN_MODEL: z.string().default('gemini-3.5-flash-lite'),
  AI_LLM_EXPLANATIONS: bool.default(true),

  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_OAUTH_SCOPES: z.string().default('read:user'),
  GITHUB_TOKEN: z.string().optional(),
  FIGMA_CLIENT_ID: z.string().optional(),
  FIGMA_CLIENT_SECRET: z.string().optional(),
  FIGMA_OAUTH_SCOPES: z.string().default('current_user:read file_metadata:read file_versions:read'),
  LINKEDIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_CLIENT_SECRET: z.string().optional(),
  LINKEDIN_OAUTH_SCOPES: z.string().default('openid profile email'),
})

export type Config = Omit<z.infer<typeof schema>, 'APP_ORIGIN' | 'MAX_UPLOAD_MB' | 'UPLOAD_STORAGE'> & {
  APP_ORIGIN: string
  MAX_UPLOAD_MB: number
  UPLOAD_STORAGE: 'fs' | 'db'
  /** Origins allowed to make state-changing requests (CSRF check). Always includes APP_ORIGIN. */
  allowedOrigins: Set<string>
  onVercel: boolean
  adminEmails: Set<string>
  encryptionKey: Buffer
  secureCookies: boolean
}

/** Vercel serverless functions reject request bodies above 4.5 MB. */
export const VERCEL_MAX_UPLOAD_MB = 4

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    throw new Error(`Invalid server configuration:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`)
  }
  const c = parsed.data
  const onVercel = Boolean(c.VERCEL)
  const https = (host?: string) => (host ? `https://${host}` : undefined)
  const appOrigin = c.APP_ORIGIN ?? https(c.VERCEL_PROJECT_PRODUCTION_URL) ?? 'http://localhost:5173'
  if (onVercel && !c.DATABASE_URL) {
    throw new Error('DATABASE_URL is required on Vercel: the function filesystem is ephemeral, so the embedded database cannot persist. Use Neon, Supabase or any Postgres with the pgvector extension.')
  }
  const key = c.TOKEN_ENCRYPTION_KEY ? Buffer.from(c.TOKEN_ENCRYPTION_KEY, 'base64') : undefined
  if ((c.NODE_ENV === 'production' || onVercel) && (!key || key.length !== 32)) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key in production')
  }
  if (key && key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes')
  const maxUpload = c.MAX_UPLOAD_MB ?? (onVercel ? VERCEL_MAX_UPLOAD_MB : 10)
  if (onVercel && maxUpload > VERCEL_MAX_UPLOAD_MB) throw new Error(`MAX_UPLOAD_MB cannot exceed ${VERCEL_MAX_UPLOAD_MB} on Vercel (4.5 MB request limit)`)
  const allowedOrigins = new Set(
    [appOrigin, ...c.ALLOWED_ORIGINS.split(','), https(c.VERCEL_URL), https(c.VERCEL_BRANCH_URL), https(c.VERCEL_PROJECT_PRODUCTION_URL)]
      .map((o) => o?.trim().replace(/\/$/, ''))
      .filter((o): o is string => Boolean(o)),
  )
  return {
    ...c,
    APP_ORIGIN: appOrigin,
    MAX_UPLOAD_MB: maxUpload,
    // On Vercel the filesystem is ephemeral, so documents are stored in Postgres (still private and access-checked).
    UPLOAD_STORAGE: c.UPLOAD_STORAGE ?? (onVercel ? 'db' : 'fs'),
    allowedOrigins,
    onVercel,
    adminEmails: new Set(c.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
    // Development falls back to an ephemeral key: tokens stored with it become unreadable after restart (forces reconnect).
    encryptionKey: key ?? Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(32))),
    secureCookies: appOrigin.startsWith('https://'),
  }
}
