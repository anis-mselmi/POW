import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Monitor, Moon, RotateCcw, Save, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useCurrentUser } from '@/hooks/use-session'
import { ROLE_LABEL } from '@/lib/format'
import type { ThemePreference } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { PageHeader, PrototypeNotice, SectionTitle } from '@/components/shared/Blocks'
import { UserAvatar } from '@/components/shared/Avatars'
import { RoleSwitcher } from '@/components/layout/RoleSwitcher'

export default function SettingsPage() {
  const user = useCurrentUser()
  const updateUser = useAppStore((s) => s.updateUser)
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)
  const resetDemo = useAppStore((s) => s.resetDemo)
  const logout = useAppStore((s) => s.logout)
  const navigate = useNavigate()
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [title, setTitle] = useState(user?.title ?? '')
  const [error, setError] = useState<string>()

  if (!user) return null

  const save = () => {
    if (name.trim().length < 2) return setError('Name is required.')
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address.')
    setError(undefined)
    updateUser(user.id, { name: name.trim(), email: email.trim(), title: title.trim() })
    toast.success('Settings saved')
  }

  const themes: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Account details, appearance and demo controls." />

      <Card className="gap-5 p-6">
        <SectionTitle title="Profile settings" className="mb-0" />
        <div className="flex items-center gap-3">
          <UserAvatar name={user.name} color={user.avatarColor} size="lg" />
          <div>
            <div className="font-medium">{user.name}</div>
            <div className="text-sm text-muted-foreground">{ROLE_LABEL[user.role]} · {user.isDemo ? 'Seeded demo account' : 'Locally created account'}</div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="s-name">Display name</Label><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="s-email">Email</Label><Input id="s-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="s-title">Title</Label><Input id="s-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end"><Button onClick={save}><Save /> Save</Button></div>
      </Card>

      <Card className="gap-4 p-6">
        <SectionTitle title="Appearance" className="mb-0" />
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {themes.map((t) => (
            <button key={t.value} role="radio" aria-checked={theme === t.value} onClick={() => setTheme(t.value)}
              className={cn('flex flex-col items-center gap-2 rounded-lg border p-4 text-sm transition-colors', theme === t.value ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent')}>
              <t.icon className="size-5" /> {t.label}
            </button>
          ))}
        </div>
      </Card>

      <Card className="gap-4 p-6">
        <SectionTitle title="Demo session" className="mb-0" />
        <p className="text-sm text-muted-foreground">Switch roles to walk through the end-to-end flow. All roles share the same local data.</p>
        <div className="flex flex-wrap gap-2">
          <RoleSwitcher />
          <Button variant="outline" onClick={() => { logout(); navigate('/') }}><LogOut /> Sign out</Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="text-destructive hover:text-destructive"><RotateCcw /> Reset demo data</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset all demo data?</AlertDialogTitle>
                <AlertDialogDescription>Restores the original seed: created challenges, submissions, certificates and accounts made during the demo will be removed from this browser.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => { resetDemo(); toast.success('Demo data reset') }}>Reset</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
        <PrototypeNotice>
          SkillBridge AI is a frontend prototype. Authentication, company verification, AI matching, assessments, certificates and recruitment actions are simulated and persisted only in localStorage.
        </PrototypeNotice>
      </Card>
    </div>
  )
}
