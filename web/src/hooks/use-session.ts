import { useMemo } from 'react'
import { useMe } from '@/api/session'
import { primaryRole } from '@/hooks/use-switch-user'
import type { Role } from '@/types'

export interface SessionUser {
  id: string
  name: string
  email: string
  role: Role
  roles: string[]
}

/** The signed-in account from the API session, with its main role for navigation. */
export function useCurrentUser(): SessionUser | undefined {
  const me = useMe().data
  return useMemo(() => (me ? { id: String(me.id), name: me.name, email: me.email, role: primaryRole(me.roles), roles: me.roles } : undefined), [me])
}
