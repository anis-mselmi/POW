import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Monitor, Moon, Save, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { api, unwrap } from '@/api/client'
import { meKey, useMe, type ApiUser } from '@/api/session'
import { useUiStore } from '@/store/ui-store'
import { useSignOut } from '@/hooks/use-switch-user'
import type { ThemePreference } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { UserAvatar } from '@/components/shared/Avatars'
import { RoleSwitcher } from '@/components/layout/RoleSwitcher'

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function AccountCard({ user }: { user: ApiUser }) {
  const client = useQueryClient()
  const [name, setName] = useState(user.name)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (name.trim().length < 2) return setError('Enter your name.')
    setSaving(true)
    try {
      const out = unwrap(await api.PUT('/api/auth/me', { body: { name: name.trim() } }))
      client.setQueryData(meKey, out.user)
      setError(undefined)
      toast.success('Account updated')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="gap-5 p-6">
      <SectionTitle title="Account" className="mb-0" />
      <div className="flex items-center gap-3">
        <UserAvatar name={user.name} size="lg" />
        <div>
          <div className="font-medium">{user.name}</div>
          <div className="text-sm text-muted-foreground">
            {user.email} · {user.roles.join(', ')}
          </div>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="s-name">Display name</Label>
        <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">Changing your email address needs a verified email flow and is not available yet.</p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={() => void save()} disabled={saving}>
          <Save /> Save
        </Button>
      </div>
    </Card>
  )
}

export default function SettingsPage() {
  const me = useMe().data
  const theme = useUiStore((s) => s.theme)
  const setTheme = useUiStore((s) => s.setTheme)
  const signOut = useSignOut()

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Account details and appearance." />
      {me && <AccountCard user={me} />}

      <Card className="gap-4 p-6">
        <SectionTitle title="Appearance" className="mb-0" />
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button
              key={t.value}
              role="radio"
              aria-checked={theme === t.value}
              onClick={() => setTheme(t.value)}
              className={cn('flex flex-col items-center gap-2 rounded-lg border p-4 text-sm transition-colors', theme === t.value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent')}
            >
              <t.icon className="size-5" /> {t.label}
            </button>
          ))}
        </div>
      </Card>

      <Card className="gap-4 p-6">
        <SectionTitle title="Session" className="mb-0" />
        <div className="flex flex-wrap gap-2">
          {import.meta.env.DEV && <RoleSwitcher />}
          <Button variant="outline" onClick={() => void signOut()}>
            <LogOut /> Sign out
          </Button>
        </div>
        {import.meta.env.DEV && <p className="text-xs text-muted-foreground">Demo accounts (development only) come from the seeded database; run seed_demo to reset them.</p>}
      </Card>
    </div>
  )
}
