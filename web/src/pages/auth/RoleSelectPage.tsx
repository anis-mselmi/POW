import { useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { primaryRole, useSwitchUser } from '@/hooks/use-switch-user'
import { useMe } from '@/api/session'
import { useDemoAccounts, type DemoAccount } from '@/api/demo'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { Role } from '@/types'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'
import { PrototypeNotice } from '@/components/shared/Blocks'
import { Check } from 'lucide-react'
import { AuthFrame } from './AuthFrame'
import { ROLE_META } from './role-meta'

const ORDER: Role[] = ['engineer', 'company', 'reviewer', 'recruiter', 'admin']

export default function RoleSelectPage() {
  const demo = useDemoAccounts()
  const switchUser = useSwitchUser()
  const current = useMe().data
  const [params] = useSearchParams()

  const pick = (u: DemoAccount) => {
    const next = params.get('next')
    void switchUser(u, { to: next && next.startsWith('/') ? next : ROLE_HOME[primaryRole(u.roles)] })
  }

  return (
    <AuthFrame title="Choose a demo role" subtitle="Seeded demo accounts (development only). Every role works on the same database." wide>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {ORDER.map((role, i) => {
          const M = ROLE_META[role]
          const accounts = (demo.data ?? []).filter((u) => primaryRole(u.roles) === role)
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
                      key={u.email}
                      onClick={() => pick(u)}
                      className="flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      <UserAvatar name={u.name} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{u.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{u.email}</span>
                      </span>
                      {current?.email === u.email && <Check className="size-4 text-primary" aria-label="Current account" />}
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
