import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftRight, Check, LogOut, Users } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useCurrentUser } from '@/hooks/use-session'
import { featuredDemoUserIds } from '@/data/people'
import { ROLE_LABEL } from '@/lib/format'
import { useSwitchUser } from '@/hooks/use-switch-user'
import type { User } from '@/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UserAvatar } from '@/components/shared/Avatars'

export function RoleSwitcher({ compact = false }: { compact?: boolean }) {
  const users = useAppStore((s) => s.users)
  const logout = useAppStore((s) => s.logout)
  const current = useCurrentUser()
  const switchUser = useSwitchUser()
  const navigate = useNavigate()
  const featured = useMemo(() => featuredDemoUserIds.map((id) => users.find((u) => u.id === id)).filter((u): u is User => !!u), [users])

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={compact ? 'icon' : 'sm'} className="gap-2" aria-label="Switch demo account">
          <ArrowLeftRight />
          {!compact && <span>Switch role</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Demo accounts · one click to switch</DropdownMenuLabel>
        {featured.map((u) => (
          <DropdownMenuItem key={u.id} onSelect={() => switchUser(u)} className="gap-3 py-2">
            <UserAvatar name={u.name} color={u.avatarColor} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{u.name}</div>
              <div className="truncate text-xs text-muted-foreground">{ROLE_LABEL[u.role]}</div>
            </div>
            {current?.id === u.id && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/select-role')}>
          <Users /> All demo accounts…
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            logout()
            navigate('/')
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
