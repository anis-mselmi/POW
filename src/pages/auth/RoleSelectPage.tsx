import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { useAppStore } from '@/store/app-store'
import { useCurrentUser } from '@/hooks/use-session'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { Role, User } from '@/types'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'
import { PrototypeNotice } from '@/components/shared/Blocks'
import { Check } from 'lucide-react'
import { AuthFrame } from './AuthFrame'
import { ROLE_META } from './role-meta'

const ORDER: Role[] = ['engineer', 'company', 'reviewer', 'recruiter', 'admin']

export default function RoleSelectPage() {
  const users = useAppStore((s) => s.users)
  const login = useAppStore((s) => s.login)
  const current = useCurrentUser()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const pick = (u: User) => {
    login(u.id)
    toast.success(`Now viewing as ${u.name}`, { description: ROLE_LABEL[u.role] })
    const next = params.get('next')
    navigate(next && next.startsWith('/') ? next : ROLE_HOME[u.role])
  }

  return (
    <AuthFrame title="Choose a demo role" subtitle="Every role shares the same local data, so actions in one role show up instantly in the others." wide>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {ORDER.map((role, i) => {
          const M = ROLE_META[role]
          const accounts = users.filter((u) => u.role === role)
          return (
            <motion.div key={role} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Card className="h-full gap-4 p-5">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                    <M.icon className="size-5" aria-hidden />
                  </div>
                  <div>
                    <h2 className="font-semibold">{ROLE_LABEL[role]}</h2>
                    <p className="text-xs text-muted-foreground">{accounts.length} demo account{accounts.length === 1 ? '' : 's'}</p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{M.description}</p>
                <div className="mt-auto grid gap-1.5">
                  {accounts.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => pick(u)}
                      className="flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      <UserAvatar name={u.name} color={u.avatarColor} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{u.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{u.title}</span>
                      </span>
                      {current?.id === u.id && <Check className="size-4 text-primary" aria-label="Current account" />}
                    </button>
                  ))}
                </div>
              </Card>
            </motion.div>
          )
        })}
      </div>
      <PrototypeNotice className="mx-auto mt-6 max-w-2xl">
        Recommended demo path: Nadia (Company) → Yasmine (Engineer) → Rafael (Reviewer) → Yasmine → Leila (Recruiter) → Yasmine.
      </PrototypeNotice>
    </AuthFrame>
  )
}
