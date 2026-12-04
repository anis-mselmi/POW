import { useNavigate } from 'react-router-dom'
import { ArrowLeftRight, Check, LogOut, Users } from 'lucide-react'
import { useMe } from '@/api/session'
import { featured, useDemoAccounts } from '@/api/demo'
import { ROLE_LABEL } from '@/lib/format'
import { primaryRole, useSignOut, useSwitchUser } from '@/hooks/use-switch-user'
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
  const demo = useDemoAccounts()
  const me = useMe().data
  const signOut = useSignOut()
  const switchUser = useSwitchUser()
  const navigate = useNavigate()
  const accounts = featured(demo.data ?? [])
  if (accounts.length === 0) return null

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
        {accounts.map((u) => (
          <DropdownMenuItem key={u.email} onSelect={() => void switchUser(u)} className="gap-3 py-2">
            <UserAvatar name={u.name} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{u.name}</div>
              <div className="truncate text-xs text-muted-foreground">{ROLE_LABEL[primaryRole(u.roles)]}</div>
            </div>
            {me?.email === u.email && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/select-role')}>
          <Users /> All demo accounts…
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            void signOut()
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
