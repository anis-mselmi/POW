export type AppMode = 'demo' | 'live'

/** Set at build time. Demo mode never contacts the backend; live mode never silently falls back to demo identities. */
export const APP_MODE: AppMode = import.meta.env.VITE_APP_MODE === 'live' ? 'live' : 'demo'
export const isLive = APP_MODE === 'live'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  if (!isLive) throw new ApiError(0, 'demo_mode', 'The backend is disabled in demo mode')
  const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET')
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'x-skillbridge-csrf': '1' } : {}),
      },
      body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    })
  } catch {
    throw new ApiError(0, 'unreachable', 'The SkillBridge API is unreachable')
  }
  const text = await res.text()
  let data = null as T
  try {
    data = text ? (JSON.parse(text) as T) : data
  } catch {
    if (res.ok) throw new ApiError(res.status, 'bad_response', 'The API returned an unreadable response')
  }
  if (!res.ok) {
    const d = data as { error?: string; message?: string } | null
    throw new ApiError(res.status, d?.error ?? 'error', d?.message ?? `Request failed (${res.status})`)
  }
  return data
}

export interface Health {
  ok: boolean
  mode: 'live'
  database: 'pglite' | 'postgres'
  ai: { embeddings: boolean; embeddingModel: string | null; explanations: boolean; explanationModel: string | null }
  integrations: Record<'github' | 'figma' | 'linkedin', { configured: boolean; scopes: string }>
  github: { serverToken: boolean }
  businessRegistry: { adapters: string[]; note: string }
}
