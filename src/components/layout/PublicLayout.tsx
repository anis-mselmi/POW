import { Suspense } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { useCurrentUser } from '@/hooks/use-session'
import { ROLE_HOME } from '@/lib/format'
import { Wordmark } from '@/components/brand/BrandIcons'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from './TopbarWidgets'
import { DemoBanner, PageSpinner } from './AppShell'

export function PublicHeader({ links = true }: { links?: boolean }) {
  const user = useCurrentUser()
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link to="/" aria-label="SkillBridge AI home">
          <Wordmark />
        </Link>
        {links && (
          <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex" aria-label="Landing">
            <a href="/#how" className="hover:text-foreground">How it works</a>
            <a href="/#engineers" className="hover:text-foreground">Engineers</a>
            <a href="/#companies" className="hover:text-foreground">Companies</a>
            <a href="/#marketplace" className="hover:text-foreground">Challenges</a>
            <a href="/#faq" className="hover:text-foreground">FAQ</a>
          </nav>
        )}
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <Button asChild size="sm">
              <Link to={ROLE_HOME[user.role]}>Open dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link to="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/select-role">Try the demo</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

export function PublicLayout() {
  return (
    <div className="min-h-screen">
      <DemoBanner />
      <PublicHeader />
      <Suspense fallback={<PageSpinner />}>
        <Outlet />
      </Suspense>
    </div>
  )
}

export function BareLayout() {
  return (
    <div className="min-h-screen">
      <DemoBanner />
      <PublicHeader links={false} />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Suspense fallback={<PageSpinner />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
