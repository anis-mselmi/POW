import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2, Lock } from 'lucide-react'
import { useMe } from '@/api/session'
import { useDemoAccounts } from '@/api/demo'
import { useSwitchUser } from '@/hooks/use-switch-user'
import { ROLE_LABEL } from '@/lib/format'
import type { Role } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'

function Checking() {
  return (
    <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Checking your session">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe()
  const location = useLocation()
  if (me.isPending) return <Checking />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <>{children}</>
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const me = useMe()
  const location = useLocation()
  const demo = useDemoAccounts()
  const switchUser = useSwitchUser()

  if (me.isPending) return <Checking />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (me.data.roles.some((r) => roles.includes(r as Role))) return <>{children}</>

  const candidates = (demo.data ?? []).filter((a) => a.roles.some((r) => roles.includes(r as Role))).slice(0, 3)
  return (
    <div className="mx-auto max-w-lg py-12">
      <Card className="items-center p-8 text-center">
        <div className="grid size-12 place-items-center rounded-full bg-muted">
          <Lock className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <div>
          <h1 className="text-lg font-semibold">This view is for {roles.map((r) => ROLE_LABEL[r]).join(' or ')} accounts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You are signed in as {me.data.name}.{candidates.length > 0 && ' Switch demo account to continue on this page.'}
          </p>
        </div>
        {candidates.length > 0 && (
          <div className="flex w-full flex-col gap-2">
            {candidates.map((a) => (
              <Button key={a.email} variant="outline" className="h-auto justify-start gap-3 py-2" onClick={() => void switchUser(a, { stay: true })}>
                <UserAvatar name={a.name} size="sm" />
                <span className="text-left">
                  <span className="block text-sm font-medium">Continue as {a.name}</span>
                  <span className="block text-xs text-muted-foreground">{a.roles.map((r) => ROLE_LABEL[r as Role] ?? r).join(', ')}</span>
                </span>
              </Button>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
