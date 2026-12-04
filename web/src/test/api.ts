import { vi } from 'vitest'

type Answer = { status?: number; body?: unknown }
export type Reply = Answer | ((request: Request) => Answer | Promise<Answer>)

/** Stubs fetch for API tests. Keys are "METHOD /path" (query string ignored); unknown routes answer 404. */
export function mockApi(routes: Record<string, Reply>) {
  const calls: Request[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    calls.push(request)
    const url = new URL(request.url)
    const key = `${request.method} ${url.pathname}`
    if (url.pathname === '/api/auth/csrf') {
      document.cookie = 'csrftoken=test-token; path=/'
      return Response.json({ csrf_token: 'test-token' })
    }
    const route = routes[key]
    if (!route) return Response.json({ error: 'not_found', message: `No mock for ${key}` }, { status: 404 })
    const reply = typeof route === 'function' ? await route(request.clone()) : route
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls, fetchMock }
}
