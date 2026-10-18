import type { IncomingMessage, ServerResponse } from 'node:http'
import { createRuntime, type Runtime } from './bootstrap.js'

let runtime: Promise<Runtime> | null = null

/**
 * Vercel Node.js function handler. The Fastify app is built once per warm instance and reused;
 * a failed start is not cached, so the next request retries.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    runtime ??= createRuntime({ logger: true }).then(async (r) => {
      await r.app.ready()
      return r
    })
    const { app } = await runtime
    app.server.emit('request', req, res)
  } catch (e) {
    runtime = null
    res.statusCode = 503
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ error: 'server_misconfigured', message: e instanceof Error ? e.message : 'API failed to start' }))
  }
}
