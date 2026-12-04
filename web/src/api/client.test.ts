import { afterEach, describe, expect, it, vi } from 'vitest'
import { csrfMiddleware, ensureCsrfCookie, readCookie } from './client'

afterEach(() => {
  document.cookie = 'csrftoken=; Max-Age=0; path=/'
  vi.restoreAllMocks()
})

describe('readCookie', () => {
  it('returns the decoded value of a named cookie', () => {
    expect(readCookie('a', { cookie: 'x=1; a=hello%20world' })).toBe('hello world')
  })

  it('returns null when the cookie is absent', () => {
    expect(readCookie('missing', { cookie: 'x=1' })).toBeNull()
  })
})

describe('ensureCsrfCookie', () => {
  it('fetches the CSRF endpoint when no cookie is set', async () => {
    const fetchSpy = vi.fn(async () => {
      document.cookie = 'csrftoken=fresh-token; path=/'
      return new Response('{}')
    })
    const token = await ensureCsrfCookie(fetchSpy as unknown as typeof fetch)
    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/csrf', { credentials: 'same-origin' })
    expect(token).toBe('fresh-token')
  })

  it('does not refetch when the cookie already exists', async () => {
    document.cookie = 'csrftoken=existing; path=/'
    const fetchSpy = vi.fn()
    expect(await ensureCsrfCookie(fetchSpy as unknown as typeof fetch)).toBe('existing')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('csrfMiddleware', () => {
  it('adds the token header to unsafe requests', async () => {
    document.cookie = 'csrftoken=tok-123; path=/'
    const request = new Request('http://localhost/api/auth/logout', { method: 'POST' })
    const result = await csrfMiddleware.onRequest!({ request } as never)
    expect((result as Request).headers.get('X-CSRFToken')).toBe('tok-123')
  })

  it('leaves safe requests untouched', async () => {
    const request = new Request('http://localhost/api/auth/me', { method: 'GET' })
    const result = await csrfMiddleware.onRequest!({ request } as never)
    expect(result).toBeUndefined()
  })
})
