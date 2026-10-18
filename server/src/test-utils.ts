import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { loadConfig } from './config.js'
import { createDb, type Db } from './database/db.js'
import { buildApp, CSRF_HEADER } from './app.js'
import type { Ctx, DnsLike } from './context.js'
import { normalize, type EmbeddingProvider, type EmbeddingTask, type TextProvider } from './ai/provider.js'
import { clearMemoryCache } from './ai/embeddings.js'

/** Concept-based fake embedder: texts sharing a concept get similar vectors, independent of exact words. */
const CONCEPTS: [string, RegExp][] = [
  ['db', /postgres|sql|database|query|queries|index/i],
  ['jvm', /java\b|spring|jvm|junit/i],
  ['api', /\bapi\b|rest|endpoint|backend|latency/i],
  ['web', /react|typescript|frontend|router|component/i],
  ['design', /figma|design|dashboard layout|ux|accessib/i],
  ['ml', /pytorch|machine learning|model|inference|onnx/i],
  ['ops', /docker|kubernetes|nginx|deploy|compose/i],
  ['py', /python|django|fastapi/i],
]

export class FakeEmbedder implements EmbeddingProvider {
  readonly name = 'fake'
  readonly model = 'fake-embedding'
  readonly dim = 768
  calls = 0
  texts = 0
  fail = false
  async embed(texts: string[], _task: EmbeddingTask) {
    void _task
    if (this.fail) {
      const { AiProviderError } = await import('./ai/provider.js')
      throw new AiProviderError('fake provider outage', 503)
    }
    this.calls++
    this.texts += texts.length
    return texts.map((t) => {
      const v = new Array(this.dim).fill(0.02)
      CONCEPTS.forEach(([, re], i) => {
        if (re.test(t)) v[i * 10] = 1
      })
      let h = 0
      for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0
      v[700 + (h % 60)] += 0.15
      return normalize(v)
    })
  }
}

export class FakeText implements TextProvider {
  readonly model = 'fake-llm'
  constructor(public reply: string) {}
  async generateJson() {
    return this.reply
  }
}

export type Route = (url: URL, init: RequestInit) => { status?: number; body?: unknown; headers?: Record<string, string> } | undefined

export function fakeFetch(routes: Route[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    calls.push({ url: url.href, init })
    for (const r of routes) {
      const res = r(url, init)
      if (res) return new Response(res.body === undefined ? '' : JSON.stringify(res.body), { status: res.status ?? 200, headers: { 'content-type': 'application/json', ...res.headers } })
    }
    return new Response(JSON.stringify({ message: 'not mocked' }), { status: 404 })
  }) as typeof fetch
  return Object.assign(fn, { calls })
}

export const fakeDns = (mx: Record<string, string[]> = {}, a: Record<string, string[]> = {}): DnsLike => ({
  resolveMx: async (h) => {
    if (!mx[h]) throw new Error('ENOTFOUND')
    return mx[h].map((exchange, priority) => ({ exchange, priority }))
  },
  resolve4: async (h) => {
    if (!a[h]) throw new Error('ENOTFOUND')
    return a[h]
  },
})

export interface TestApp {
  app: FastifyInstance
  ctx: Ctx
  db: Db
  embedder: FakeEmbedder
}

export async function makeApp(opts: { env?: Record<string, string>; routes?: Route[]; dns?: DnsLike; embedder?: EmbeddingProvider | null; textModel?: TextProvider | null } = {}): Promise<TestApp> {
  clearMemoryCache()
  const config = loadConfig({
    NODE_ENV: 'test',
    APP_ORIGIN: 'http://localhost:5173',
    UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'sb-uploads-')),
    TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    ADMIN_EMAILS: 'admin@pow.test',
    ...opts.env,
  } as NodeJS.ProcessEnv)
  const db = await createDb({ memory: true })
  const embedder = opts.embedder === undefined ? new FakeEmbedder() : opts.embedder
  const ctx: Ctx = { config, db, fetch: fakeFetch(opts.routes ?? []), dns: opts.dns ?? fakeDns(), embedder, textModel: opts.textModel ?? null }
  const app = await buildApp(ctx)
  return { app, ctx, db, embedder: embedder instanceof FakeEmbedder ? embedder : new FakeEmbedder() }
}

export const csrf = { [CSRF_HEADER]: '1', origin: 'http://localhost:5173' }

export async function signUp(app: FastifyInstance, email: string, role: 'engineer' | 'company' = 'engineer', name = 'Test User') {
  const res = await app.inject({ method: 'POST', url: '/api/auth/register', headers: csrf, payload: { name, email, password: 'correct horse battery', role } })
  if (res.statusCode !== 200) throw new Error(`signup failed: ${res.body}`)
  const cookie = res.cookies.find((c) => c.name === 'pow_session')!
  return { cookie: `pow_session=${cookie.value}`, user: res.json().user as { id: string; role: string } }
}

export function multipart(fields: Record<string, string>, file: { name: string; content: Buffer; type?: string }) {
  const boundary = '----sbtest' + Math.random().toString(16).slice(2)
  const parts: Buffer[] = []
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type ?? 'application/octet-stream'}\r\n\r\n`))
  parts.push(file.content, Buffer.from(`\r\n--${boundary}--\r\n`))
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}
