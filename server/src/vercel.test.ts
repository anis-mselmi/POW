// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from './config.js'
import { csrf, fakeDns, makeApp, multipart, signUp } from './test-utils.js'

const KEY = Buffer.alloc(32, 9).toString('base64')
const vercelEnv = (extra: Record<string, string> = {}) =>
  ({ VERCEL: '1', VERCEL_URL: 'pow-git-feature-anis.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'pow.vercel.app', DATABASE_URL: 'postgres://u:p@db.example/pow', TOKEN_ENCRYPTION_KEY: KEY, ...extra }) as NodeJS.ProcessEnv

describe('Vercel configuration', () => {
  it('refuses to start without an external database instead of losing data on the ephemeral filesystem', () => {
    expect(() => loadConfig(vercelEnv({ DATABASE_URL: '' }))).toThrow(/DATABASE_URL is required on Vercel/)
  })

  it('requires a token encryption key on Vercel', () => {
    expect(() => loadConfig(vercelEnv({ TOKEN_ENCRYPTION_KEY: '' }))).toThrow(/TOKEN_ENCRYPTION_KEY/)
  })

  it('derives the app origin, allows preview origins, stores documents in Postgres and caps uploads', () => {
    const c = loadConfig(vercelEnv())
    expect(c.APP_ORIGIN).toBe('https://pow.vercel.app')
    expect(c.secureCookies).toBe(true)
    expect([...c.allowedOrigins]).toEqual(expect.arrayContaining(['https://pow.vercel.app', 'https://pow-git-feature-anis.vercel.app']))
    expect(c.UPLOAD_STORAGE).toBe('db')
    expect(c.MAX_UPLOAD_MB).toBe(4)
    expect(() => loadConfig(vercelEnv({ MAX_UPLOAD_MB: '10' }))).toThrow(/4.5 MB/)
  })

  it('keeps local defaults off Vercel', () => {
    const c = loadConfig({} as NodeJS.ProcessEnv)
    expect(c).toMatchObject({ APP_ORIGIN: 'http://localhost:5173', UPLOAD_STORAGE: 'fs', MAX_UPLOAD_MB: 10, onVercel: false })
  })

  it('accepts state-changing requests from an allowed preview origin, and still blocks others', async () => {
    const { app } = await makeApp({ env: { ALLOWED_ORIGINS: 'https://pow-preview.vercel.app' } })
    const ok = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...csrf, origin: 'https://pow-preview.vercel.app' }, payload: {} })
    expect(ok.statusCode).toBe(200)
    const blocked = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...csrf, origin: 'https://evil.vercel.app' }, payload: {} })
    expect(blocked.statusCode).toBe(403)
  })
})

describe('Postgres document storage (used on Vercel)', () => {
  it('stores verification documents in the database and serves them only through the access-checked route', async () => {
    const { app, db } = await makeApp({ env: { UPLOAD_STORAGE: 'db' }, dns: fakeDns({ 'acme.tn': ['mx.acme.tn'] }, { 'acme.tn': ['203.0.113.1'] }) })
    const owner = await signUp(app, 'ceo@acme.tn', 'company')
    await app.inject({
      method: 'PUT',
      url: '/api/company/profile',
      headers: { ...csrf, cookie: owner.cookie },
      payload: { legalName: 'Acme SARL', country: 'TN', website: 'https://acme.tn', emailDomain: 'acme.tn', address: '1 Rue X, Tunis', representativeName: 'Sami', representativeRole: 'CEO' },
    })
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 65)])
    const mp = multipart({ kind: 'business-registration' }, { name: 'rne.pdf', content: pdf })
    const up = await app.inject({ method: 'POST', url: '/api/company/evidence', headers: { ...csrf, cookie: owner.cookie, ...mp.headers }, payload: mp.payload })
    expect(up.statusCode).toBe(200)
    const blobs = await db.query<{ n: number }>('select count(*)::int as n from evidence_blobs')
    expect(blobs.rows[0].n).toBe(1)
    const dl = await app.inject({ url: `/api/evidence/${up.json().id}/download`, headers: { cookie: owner.cookie } })
    expect(dl.statusCode).toBe(200)
    expect(dl.rawPayload.equals(pdf)).toBe(true)
    const stranger = await signUp(app, 'x@example.com', 'company')
    expect((await app.inject({ url: `/api/evidence/${up.json().id}/download`, headers: { cookie: stranger.cookie } })).statusCode).toBe(403)
  })
})

describe('Vercel function handler', () => {
  let server: Server | undefined
  afterEach(() => {
    server?.close()
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('answers with a clear 503 when misconfigured, instead of crashing', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('DATABASE_URL', '')
    const { default: handler } = await import('./vercel.js')
    server = createServer((req, res) => void handler(req, res)).listen(0)
    const { port } = server.address() as AddressInfo
    const res = await fetch(`http://127.0.0.1:${port}/api/health`)
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'server_misconfigured', message: expect.stringMatching(/DATABASE_URL/) })
  })
})
