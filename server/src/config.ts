import { z } from 'zod'

const bool = z.enum(['true', 'false']).transform((v) => v === 'true')

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('127.0.0.1'),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default('server/.data/pglite'),
  UPLOAD_DIR: z.string().default('server/.data/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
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

export type Config = z.infer<typeof schema> & { adminEmails: Set<string>; encryptionKey: Buffer; secureCookies: boolean }

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    throw new Error(`Invalid server configuration:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`)
  }
  const c = parsed.data
  const key = c.TOKEN_ENCRYPTION_KEY ? Buffer.from(c.TOKEN_ENCRYPTION_KEY, 'base64') : undefined
  if (c.NODE_ENV === 'production' && (!key || key.length !== 32)) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key in production')
  }
  if (key && key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes')
  return {
    ...c,
    adminEmails: new Set(c.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
    // Development falls back to an ephemeral key: tokens stored with it become unreadable after restart (forces reconnect).
    encryptionKey: key ?? Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(32))),
    secureCookies: c.APP_ORIGIN.startsWith('https://'),
  }
}
