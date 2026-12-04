import { useQuery, type QueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type ApiUser = components['schemas']['UserOut']

export const meKey = ['auth', 'me'] as const

async function fetchMe(): Promise<ApiUser | null> {
  return unwrap(await api.GET('/api/auth/me')).user ?? null
}

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, staleTime: 60_000 })
}

/** Everything except the session itself is refetched for the new identity; mounted views keep their observers. */
function resetUserData(client: QueryClient): Promise<void> {
  return client.resetQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
}

async function afterSignIn(client: QueryClient, user: ApiUser): Promise<ApiUser> {
  client.setQueryData(meKey, user)
  void resetUserData(client)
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
  client.setQueryData(meKey, null)
  void resetUserData(client)
}
