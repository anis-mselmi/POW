import { createRuntime } from './bootstrap.js'

const { app, db, config } = await createRuntime({ logger: true })

const close = async () => {
  await app.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)

await app.listen({ port: config.PORT, host: config.HOST })
app.log.info(`POW API on http://${config.HOST}:${config.PORT} (db: ${db.kind}, ai: ${config.GEMINI_API_KEY ? config.AI_EMBEDDING_MODEL : 'off'})`)
