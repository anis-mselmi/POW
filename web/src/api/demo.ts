import { useQuery } from '@tanstack/react-query'
import { api, ApiRequestError, unwrap } from './client'
import type { components } from './schema'

export type DemoAccount = components['schemas']['DemoAccountOut']

/** Seeded demo accounts for the quick login. Empty when the server has demo login switched off (production). */
export function useDemoAccounts() {
  return useQuery({
    queryKey: ['demo-accounts'],
    staleTime: Infinity,
    queryFn: async (): Promise<DemoAccount[]> => {
      try {
        return unwrap(await api.GET('/api/auth/demo-accounts'))
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 404) return []
        throw e
      }
    },
  })
}

export const FEATURED_DEMO_EMAILS = ['yasmine@demo.pow.example', 'nadia@novagrid.example', 'rafael@novagrid.example', 'leila@novagrid.example', 'alex@pow.example']

export function featured(accounts: DemoAccount[]): DemoAccount[] {
  return FEATURED_DEMO_EMAILS.map((email) => accounts.find((a) => a.email === email)).filter((a): a is DemoAccount => !!a)
}
