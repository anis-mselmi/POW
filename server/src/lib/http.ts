export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code = 'error',
  ) {
    super(message)
  }
}

export const badRequest = (m: string, code = 'bad_request') => new HttpError(400, m, code)
export const unauthorized = (m = 'Sign in required', code = 'unauthorized') => new HttpError(401, m, code)
export const forbidden = (m = 'Not allowed', code = 'forbidden') => new HttpError(403, m, code)
export const notFound = (m = 'Not found') => new HttpError(404, m, 'not_found')
export const conflict = (m: string, code = 'conflict') => new HttpError(409, m, code)
export const unavailable = (m: string, code = 'unavailable') => new HttpError(503, m, code)

export type FetchLike = typeof fetch

/** Provider request with timeout. Never pass user-controlled hosts here — callers build URLs from fixed API origins. */
export async function fetchJson<T>(fetchImpl: FetchLike, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<{ status: number; ok: boolean; data: T | null; headers: Headers }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 15_000)
  try {
    const res = await fetchImpl(url, { ...init, signal: ctrl.signal })
    const text = await res.text()
    let data: T | null = null
    try {
      data = text ? (JSON.parse(text) as T) : null
    } catch {
      data = null
    }
    return { status: res.status, ok: res.ok, data, headers: res.headers }
  } finally {
    clearTimeout(timer)
  }
}
