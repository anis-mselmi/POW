import { promises as dns } from 'node:dns'
import { loadConfig } from './config'
import { createDb } from './database/db'
import { buildApp } from './app'
import { GeminiEmbeddings, GeminiText } from './ai/provider'

const config = loadConfig()
const db = await createDb({ databaseUrl: config.DATABASE_URL, pgliteDir: config.PGLITE_DIR })
const app = await buildApp(
  {
    config,
    db,
    fetch: globalThis.fetch,
    dns,
    embedder: config.GEMINI_API_KEY ? new GeminiEmbeddings(config.GEMINI_API_KEY, config.AI_EMBEDDING_MODEL, config.AI_EMBEDDING_DIM, globalThis.fetch) : null,
    textModel: config.GEMINI_API_KEY ? new GeminiText(config.GEMINI_API_KEY, config.AI_EXPLAIN_MODEL, globalThis.fetch) : null,
  },
  { logger: true },
)

if (!config.TOKEN_ENCRYPTION_KEY) app.log.warn('TOKEN_ENCRYPTION_KEY not set: using an ephemeral key (stored OAuth tokens will not survive a restart).')
if (!config.ADMIN_EMAILS) app.log.warn('ADMIN_EMAILS not set: nobody can access the live admin dashboard.')

const close = async () => {
  await app.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)

await app.listen({ port: config.PORT, host: config.HOST })
app.log.info(`SkillBridge API on http://${config.HOST}:${config.PORT} (db: ${db.kind}, ai: ${config.GEMINI_API_KEY ? config.AI_EMBEDDING_MODEL : 'off'})`)
