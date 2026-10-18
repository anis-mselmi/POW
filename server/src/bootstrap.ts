import { promises as dns } from 'node:dns'
import type { FastifyInstance } from 'fastify'
import { loadConfig, type Config } from './config.js'
import { createDb, type Db } from './database/db.js'
import { buildApp } from './app.js'
import { GeminiEmbeddings, GeminiText } from './ai/provider.js'

export interface Runtime {
  app: FastifyInstance
  db: Db
  config: Config
}

/** Builds the production app context. Shared by the local server (index.ts) and the Vercel function (api/). */
export async function createRuntime(opts: { logger?: boolean; env?: NodeJS.ProcessEnv } = {}): Promise<Runtime> {
  const config = loadConfig(opts.env)
  const db = await createDb({ databaseUrl: config.DATABASE_URL, pgliteDir: config.PGLITE_DIR, serverless: config.onVercel })
  const app = await buildApp(
    {
      config,
      db,
      fetch: globalThis.fetch,
      dns,
      embedder: config.GEMINI_API_KEY ? new GeminiEmbeddings(config.GEMINI_API_KEY, config.AI_EMBEDDING_MODEL, config.AI_EMBEDDING_DIM, globalThis.fetch) : null,
      textModel: config.GEMINI_API_KEY ? new GeminiText(config.GEMINI_API_KEY, config.AI_EXPLAIN_MODEL, globalThis.fetch) : null,
    },
    { logger: opts.logger },
  )
  if (!config.TOKEN_ENCRYPTION_KEY) app.log.warn('TOKEN_ENCRYPTION_KEY not set: using an ephemeral key (stored OAuth tokens will not survive a restart).')
  if (!config.ADMIN_EMAILS) app.log.warn('ADMIN_EMAILS not set: nobody can access the live admin dashboard.')
  return { app, db, config }
}
