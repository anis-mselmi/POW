import createClient, { type Middleware } from 'openapi-fetch'
import type { paths } from './schema'

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const CSRF_COOKIE = 'csrftoken'
const CSRF_HEADER = 'X-CSRFToken'

export function readCookie(name: string, source: { cookie: string } = document): string | null {
  try {
    const match = source.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))
    return match ? decodeURIComponent(match.slice(name.length + 1)) : null
  } catch {
    return null
  }
}

export async function ensureCsrfCookie(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE)
  if (existing) return existing
  await fetchImpl('/api/auth/csrf', { credentials: 'same-origin' })
  return readCookie(CSRF_COOKIE)
}

export const csrfMiddleware: Middleware = {
  async onRequest({ request }) {
    if (!UNSAFE.has(request.method)) return undefined
    const token = (await ensureCsrfCookie()) ?? readCookie(CSRF_COOKIE)
    if (token) request.headers.set(CSRF_HEADER, token)
    return request
  },
}

export const api = createClient<paths>({ baseUrl: globalThis.location?.origin ?? '', credentials: 'same-origin', fetch: (request) => globalThis.fetch(request) })
api.use(csrfMiddleware)

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Returns the data of an openapi-fetch result, or throws an ApiRequestError with the server's code and message. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.ok && result.data !== undefined) return result.data
  const body = (result.error ?? {}) as { error?: string; message?: string; detail?: string }
  const status = result.response.status
  throw new ApiRequestError(status, body.error ?? 'error', body.message ?? body.detail ?? `Request failed (${status})`)
}
