import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { User } from '@/types'

export function useSwitchUser() {
  const login = useAppStore((s) => s.login)
  const navigate = useNavigate()
  return (user: User, opts: { stay?: boolean; to?: string } = {}) => {
    login(user.id)
    toast.success(`Now viewing as ${user.name}`, { description: ROLE_LABEL[user.role] })
    if (opts.to) navigate(opts.to)
    else if (!opts.stay) navigate(ROLE_HOME[user.role])
  }
}
