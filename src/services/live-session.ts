import { create } from 'zustand'
import { api, isLive, type Health } from './api'

export type LiveRole = 'engineer' | 'company' | 'admin'
export interface LiveUser {
  id: string
  email: string
  name: string
  role: LiveRole
}

interface LiveState {
  health: Health | null
  healthError: string | null
  user: LiveUser | null
  ready: boolean
  init: () => Promise<void>
  refreshHealth: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  register: (input: { name: string; email: string; password: string; role: 'engineer' | 'company' }) => Promise<void>
  logout: () => Promise<void>
}

/**
 * Real authenticated identity (httpOnly session cookie). Deliberately NOT persisted to localStorage and never merged
 * with the fictional demo accounts in the app store.
 */
export const useLiveSession = create<LiveState>()((set, get) => ({
  health: null,
  healthError: null,
  user: null,
  ready: !isLive,
  init: async () => {
    if (!isLive) return
    await get().refreshHealth()
    try {
      const { user } = await api<{ user: LiveUser | null }>('/api/auth/me')
      set({ user, ready: true })
    } catch {
      set({ user: null, ready: true })
    }
  },
  refreshHealth: async () => {
    try {
      set({ health: await api<Health>('/api/health'), healthError: null })
    } catch (e) {
      set({ health: null, healthError: e instanceof Error ? e.message : 'unreachable' })
    }
  },
  login: async (email, password) => {
    const { user } = await api<{ user: LiveUser }>('/api/auth/login', { body: { email, password } })
    set({ user })
  },
  register: async (input) => {
    const { user } = await api<{ user: LiveUser }>('/api/auth/register', { body: input })
    set({ user })
  },
  logout: async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} })
    set({ user: null })
  },
}))
