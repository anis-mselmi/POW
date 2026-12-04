import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useCurrentUser } from '@/hooks/use-session'
import { useSwitchUser } from '@/hooks/use-switch-user'
import { featuredDemoUserIds } from '@/data/people'
import { ROLE_LABEL } from '@/lib/format'
import type { Role } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useCurrentUser()
  const location = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <>{children}</>
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useCurrentUser()
  const users = useAppStore((s) => s.users)
  const location = useLocation()
  const switchUser = useSwitchUser()

  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (roles.includes(user.role)) return <>{children}</>

  const candidates = featuredDemoUserIds
    .map((id) => users.find((u) => u.id === id))
    .filter((u) => u && roles.includes(u.role))

  return (
    <div className="mx-auto max-w-lg py-12">
      <Card className="items-center p-8 text-center">
        <div className="grid size-12 place-items-center rounded-full bg-muted">
          <Lock className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <div>
          <h1 className="text-lg font-semibold">This view is for {roles.map((r) => ROLE_LABEL[r]).join(' or ')} accounts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You are signed in as {user.name} ({ROLE_LABEL[user.role]}). Switch demo account to continue on this page.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2">
          {candidates.map((u) => (
            <Button key={u!.id} variant="outline" className="h-auto justify-start gap-3 py-2" onClick={() => void switchUser(u!, { stay: true })}>
              <UserAvatar name={u!.name} color={u!.avatarColor} size="sm" />
              <span className="text-left">
                <span className="block text-sm font-medium">Continue as {u!.name}</span>
                <span className="block text-xs text-muted-foreground">{ROLE_LABEL[u!.role]}</span>
              </span>
            </Button>
          ))}
        </div>
      </Card>
    </div>
  )
}
