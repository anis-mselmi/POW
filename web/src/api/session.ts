import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'
import { useAppStore } from '@/store/app-store'

export type ApiUser = components['schemas']['UserOut']

export const meKey = ['auth', 'me'] as const

/** Points the legacy store at the store user with the same email, so pages not yet on the API follow the session. */
export function syncStoreUser(user: ApiUser | null): void {
  const state = useAppStore.getState()
  if (!user) {
    if (state.currentUserId) state.logout()
    return
  }
  const match = state.users.find((u) => u.email.toLowerCase() === user.email.toLowerCase())
  if (match && match.id !== state.currentUserId) state.login(match.id)
}

async function fetchMe(): Promise<ApiUser | null> {
  return unwrap(await api.GET('/api/auth/me')).user ?? null
}

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, staleTime: 60_000 })
}

async function afterSignIn(client: QueryClient, user: ApiUser): Promise<ApiUser> {
  client.clear()
  client.setQueryData(meKey, user)
  syncStoreUser(user)
  return user
}

export async function demoSignIn(client: QueryClient, email: string): Promise<ApiUser> {
  const data = unwrap(await api.POST('/api/auth/demo-login', { body: { email } }))
  return afterSignIn(client, data.user!)
}

export async function passwordSignIn(client: QueryClient, email: string, password: string): Promise<ApiUser> {
  const data = unwrap(await api.POST('/api/auth/login', { body: { email, password } }))
  return afterSignIn(client, data.user!)
}

export async function signOut(client: QueryClient): Promise<void> {
  await api.POST('/api/auth/logout')
  client.clear()
  client.setQueryData(meKey, null)
  syncStoreUser(null)
}
