import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { demoSignIn, signOut } from '@/api/session'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { Role } from '@/types'

export interface SwitchTarget {
  email: string
  name: string
  roles: string[]
}

export const primaryRole = (roles: string[]): Role => (roles[0] ?? 'engineer') as Role

/** Signs in to a seeded demo account on the API (dev-only quick login), then follows it in the app. */
export function useSwitchUser() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return async (user: SwitchTarget, opts: { stay?: boolean; to?: string } = {}) => {
    try {
      await demoSignIn(client, user.email)
    } catch (e) {
      toast.error('Could not switch account', { description: e instanceof Error ? e.message : 'The API is unreachable' })
      return
    }
    const role = primaryRole(user.roles)
    toast.success(`Now viewing as ${user.name}`, { description: ROLE_LABEL[role] })
    if (opts.to) navigate(opts.to)
    else if (!opts.stay) navigate(ROLE_HOME[role])
  }
}

export function useSignOut() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await signOut(client).catch(() => undefined)
    navigate('/')
  }
}
