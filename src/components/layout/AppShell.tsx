import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { FlaskConical, Loader2, Menu } from 'lucide-react'
import { useCurrentUser, useMyCompany } from '@/hooks/use-session'
import { ROLE_LABEL } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { User } from '@/types'
import { Wordmark } from '@/components/brand/BrandIcons'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { UserAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { navFor } from './nav'
import { RoleSwitcher } from './RoleSwitcher'
import { NotificationBell, ThemeToggle } from './TopbarWidgets'
import { ModeIndicator } from './ModeIndicator'

function SidebarNav({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const company = useMyCompany()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4">
        <Link to="/" onClick={onNavigate} aria-label="SkillBridge AI home">
          <Wordmark />
        </Link>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main">
        {navFor(user).map((group) => (
          <div key={group.section}>
            <div className="eyebrow mb-1.5 px-2">{group.section}</div>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'relative flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-[13.5px] transition-colors',
                        isActive
                          ? 'bg-foreground font-medium text-background'
                          : 'text-foreground/70 hover:bg-foreground/[0.06] hover:text-foreground',
                      )
                    }
                  >
                    <item.icon className="size-4" aria-hidden />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t p-3">
        <Link to="/settings" onClick={onNavigate} className="flex items-center gap-2.5 rounded-md p-2 hover:bg-accent">
          <UserAvatar name={user.name} color={user.avatarColor} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user.name}</div>
            <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
              {company ? (
                <>
                  {company.name} <VerificationBadge status={company.verification} />
                </>
              ) : (
                ROLE_LABEL[user.role]
              )}
            </div>
          </div>
        </Link>
      </div>
    </div>
  )
}

export function PageSpinner() {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status" aria-label="Loading">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

export function DemoBanner() {
  return (
    <div className="flex items-center justify-center gap-2 border-b border-foreground/10 bg-marker/25 px-4 py-1.5 text-center font-mono text-[10.5px] uppercase tracking-wider text-foreground/75">
      <FlaskConical className="size-3" aria-hidden />
      <span>Hackathon prototype · demo identities and records are fictional and stored in this browser</span>
    </div>
  )
}

export function AppShell() {
  const user = useCurrentUser()
  const [open, setOpen] = useState(false)
  const location = useLocation()

  if (!user) return <Outlet />

  return (
    <div className="min-h-screen">
      <div className="flex">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r bg-sidebar lg:block">
          <SidebarNav user={user} />
        </aside>
        <div className="min-w-0 flex-1">
          <DemoBanner />
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur sm:px-6">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 bg-sidebar p-0">
                <SheetHeader className="sr-only">
                  <SheetTitle>Navigation</SheetTitle>
                </SheetHeader>
                <SidebarNav user={user} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <div className="hidden min-w-0 items-center gap-2 text-sm text-muted-foreground sm:flex">
              <span className="eyebrow text-foreground">{ROLE_LABEL[user.role]}</span>
              <span className="text-foreground/30">/</span>
              <span className="truncate">{user.title}</span>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <ModeIndicator className="hidden md:inline-flex" />
              <RoleSwitcher />
              <NotificationBell />
              <ThemeToggle />
            </div>
          </header>
          <main key={location.pathname} className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
            <Suspense fallback={<PageSpinner />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
    </div>
  )
}
