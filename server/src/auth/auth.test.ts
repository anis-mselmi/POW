// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { csrf, makeApp, signUp } from '../test-utils'

describe('auth & request security', () => {
  it('registers, sets an httpOnly session cookie and returns the user from /me', async () => {
    const { app, db } = await makeApp()
    const res = await app.inject({ method: 'POST', url: '/api/auth/register', headers: csrf, payload: { name: 'Ada', email: 'ada@example.com', password: 'correct horse battery', role: 'engineer' } })
    expect(res.statusCode).toBe(200)
    const cookie = res.cookies.find((c) => c.name === 'sb_session')!
    expect(cookie.httpOnly).toBe(true)
    expect(cookie.sameSite).toBe('Lax')
    const me = await app.inject({ url: '/api/auth/me', headers: { cookie: `sb_session=${cookie.value}` } })
    expect(me.json().user).toMatchObject({ email: 'ada@example.com', role: 'engineer' })
    const { rows } = await db.query<{ password_hash: string }>('select password_hash from users')
    expect(rows[0].password_hash).toMatch(/^scrypt\$/)
    expect(rows[0].password_hash).not.toContain('correct horse')
    const sessions = await db.query<{ id_hash: string }>('select id_hash from sessions')
    expect(sessions.rows[0].id_hash).not.toBe(cookie.value)
  })

  it('grants admin only to ADMIN_EMAILS, never from the request body', async () => {
    const { app } = await makeApp()
    expect((await signUp(app, 'admin@skillbridge.test')).user.role).toBe('admin')
    const sneaky = await app.inject({ method: 'POST', url: '/api/auth/register', headers: csrf, payload: { name: 'Mallory', email: 'x@example.com', password: 'correct horse battery', role: 'admin' } })
    expect(sneaky.statusCode).toBe(400)
    expect(sneaky.json().message).toMatch(/engineer|company/)
  })

  it('rejects bad credentials, duplicate emails and weak passwords', async () => {
    const { app } = await makeApp()
    await signUp(app, 'b@example.com')
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', headers: csrf, payload: { email: 'b@example.com', password: 'wrong password!' } })).statusCode).toBe(401)
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', headers: csrf, payload: { name: 'Bee', email: 'B@example.com', password: 'correct horse battery', role: 'engineer' } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', headers: csrf, payload: { name: 'Cee', email: 'c@example.com', password: 'short', role: 'engineer' } })).statusCode).toBe(400)
  })

  it('blocks state-changing requests without the CSRF header or from another origin', async () => {
    const { app } = await makeApp()
    const noHeader = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'a@b.co', password: 'x' } })
    expect(noHeader.statusCode).toBe(403)
    const evil = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { ...csrf, origin: 'https://evil.example' }, payload: { email: 'a@b.co', password: 'x' } })
    expect(evil.statusCode).toBe(403)
    expect(evil.json().error).toBe('csrf')
  })

  it('logs out by deleting the server-side session', async () => {
    const { app } = await makeApp()
    const { cookie } = await signUp(app, 'd@example.com')
    await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...csrf, cookie } })
    expect((await app.inject({ url: '/api/auth/me', headers: { cookie } })).json().user).toBeNull()
  })
})
