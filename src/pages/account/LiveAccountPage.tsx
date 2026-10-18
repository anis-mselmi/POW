import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { isLive } from '@/services/api'
import { useLiveSession } from '@/services/live-session'
import { fraudApi } from '@/services/admin'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader, PrototypeNotice, SectionTitle } from '@/components/shared/Blocks'
import { Pill } from '@/components/shared/Pill'

function CapabilityTable() {
  const health = useLiveSession((s) => s.health)
  const error = useLiveSession((s) => s.healthError)
  const rows: [string, boolean, string][] = health
    ? [
        ['API & database', true, health.database === 'pglite' ? 'Embedded PostgreSQL (PGlite + pgvector)' : 'PostgreSQL'],
        ['AI matching', health.ai.embeddings, health.ai.embeddingModel ?? 'GEMINI_API_KEY not set'],
        ['AI explanations', health.ai.explanations, health.ai.explanationModel ?? 'disabled'],
        ['GitHub OAuth', health.integrations.github.configured, health.integrations.github.configured ? `scopes: ${health.integrations.github.scopes}` : 'GITHUB_CLIENT_ID / SECRET not set'],
        ['Figma OAuth', health.integrations.figma.configured, health.integrations.figma.configured ? `scopes: ${health.integrations.figma.scopes}` : 'FIGMA_CLIENT_ID / SECRET not set'],
        ['LinkedIn OpenID Connect', health.integrations.linkedin.configured, health.integrations.linkedin.configured ? `scopes: ${health.integrations.linkedin.scopes}` : 'LINKEDIN_CLIENT_ID / SECRET not set'],
        ['Business registry lookup', false, health.businessRegistry.note],
      ]
    : []
  return (
    <Card className="gap-0 p-0">
      <div className="border-b px-5 py-3">
        <SectionTitle title="Live capabilities" className="mb-0" />
      </div>
      {!health ? (
        <p className="px-5 py-4 text-sm text-destructive">API unreachable: {error ?? 'unknown error'}. Start it with <code className="font-mono">npm run dev:server</code>.</p>
      ) : (
        <ul className="divide-y">
          {rows.map(([label, ok, detail]) => (
            <li key={label} className="flex items-baseline gap-3 px-5 py-2.5 text-sm">
              <span className={cn('size-2 shrink-0 translate-y-[-1px] rounded-[1px]', ok ? 'bg-teal' : 'bg-foreground/25')} />
              <span className="w-48 shrink-0 font-medium">{label}</span>
              <span className="truncate text-muted-foreground">{detail}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function AuthForms() {
  const login = useLiveSession((s) => s.login)
  const register = useLiveSession((s) => s.register)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'engineer' as 'engineer' | 'company' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      if (mode === 'login') await login(form.email, form.password)
      else await register(form)
      toast.success('Signed in to your live account')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="gap-5 p-6">
      <div className="flex gap-4 border-b">
        {(['login', 'register'] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={cn('-mb-px border-b-2 pb-2 text-sm font-semibold', mode === m ? 'border-foreground' : 'border-transparent text-muted-foreground')}>
            {m === 'login' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'register' && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="la-name">Full name</Label>
              <Input id="la-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
            </div>
            <div className="space-y-1.5">
              <Label>Account type</Label>
              <div className="grid grid-cols-2 gap-2">
                {(['engineer', 'company'] as const).map((r) => (
                  <button type="button" key={r} onClick={() => setForm({ ...form, role: r })} className={cn('rounded-[3px] border px-3 py-2 text-sm capitalize', form.role === r ? 'border-foreground bg-foreground text-background' : 'hover:bg-accent')}>
                    {r}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Admin rights are granted only to addresses listed in the server’s ADMIN_EMAILS.</p>
            </div>
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="la-email">Email</Label>
          <Input id="la-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="la-pw">Password</Label>
          <Input id="la-pw" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode === 'register' && <p className="text-xs text-muted-foreground">At least 10 characters. Hashed with scrypt on the server.</p>}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy && <Loader2 className="animate-spin" />} {mode === 'login' ? 'Sign in' : 'Create live account'}
        </Button>
      </form>
    </Card>
  )
}

type MyFlag = Awaited<ReturnType<typeof fraudApi.myFlags>>['flags'][number]

function MyFlags() {
  const [flags, setFlags] = useState<MyFlag[] | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const load = () => fraudApi.myFlags().then((r) => setFlags(r.flags)).catch(() => setFlags([]))
  useEffect(() => {
    void load()
  }, [])
  if (!flags) return null
  return (
    <Card className="gap-4 p-5">
      <SectionTitle title="Risk flags on your account" className="mb-0" />
      {flags.length === 0 ? (
        <p className="text-sm text-muted-foreground">No flags. Flags are rule-based indicators reviewed by a human; they never suspend an account automatically.</p>
      ) : (
        flags.map((f) => (
          <div key={f.id} className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={f.risk === 'high' ? 'red' : f.risk === 'medium' ? 'amber' : 'neutral'}>{f.risk} risk</Pill>
              <span className="font-mono text-xs">{f.rule}</span>
              <Pill>{f.status}</Pill>
              <span className="ml-auto text-xs text-muted-foreground">{formatDate(f.created_at)}</span>
            </div>
            <p className="text-sm">{f.reason}</p>
            {f.resolution_note && <p className="text-sm text-muted-foreground">Moderator: {f.resolution_note}</p>}
            {f.appeal_text ? (
              <p className="text-sm text-muted-foreground">Your appeal: {f.appeal_text}</p>
            ) : (
              <div className="flex gap-2">
                <Textarea rows={2} placeholder="Add context or appeal (e.g. this was a team pull request)…" value={draft[f.id] ?? ''} onChange={(e) => setDraft({ ...draft, [f.id]: e.target.value })} />
                <Button
                  variant="outline"
                  onClick={() =>
                    fraudApi
                      .appeal(f.id, draft[f.id] ?? '')
                      .then(() => {
                        toast.success('Appeal sent to moderators')
                        void load()
                      })
                      .catch((e: Error) => toast.error(e.message))
                  }
                >
                  Appeal
                </Button>
              </div>
            )}
          </div>
        ))
      )}
    </Card>
  )
}

export default function LiveAccountPage() {
  const user = useLiveSession((s) => s.user)
  const ready = useLiveSession((s) => s.ready)
  const logout = useLiveSession((s) => s.logout)

  if (!isLive) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader eyebrow="Live account" title="Demo mode is active" description="This build runs without a backend. Real accounts, AI matching, OAuth integrations and company verification need live mode." />
        <PrototypeNotice>
          Start the API with <code className="font-mono">npm run dev:server</code> and the web app with <code className="font-mono">VITE_APP_MODE=live npm run dev</code> (or <code className="font-mono">npm run dev:all</code> with <code className="font-mono">.env.local</code>). See <span className="font-mono">docs/FEATURE_STATUS.md</span>.
        </PrototypeNotice>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Live account"
        title={user ? `Signed in as ${user.name}` : 'Your real SkillBridge account'}
        description="Separate from the fictional demo identities in the role switcher. Demo data is never merged into a real account."
        actions={
          user && (
            <Button variant="outline" onClick={() => logout().then(() => toast('Signed out of live account'))}>
              <LogOut /> Sign out
            </Button>
          )
        }
      />
      <CapabilityTable />
      {!ready ? null : user ? (
        <>
          <Card className="gap-3 p-5">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-mono">{user.email}</span>
              <Pill tone="violet">{user.role}</Pill>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm"><Link to="/integrations">Integrations</Link></Button>
              {user.role === 'company' && <Button asChild variant="outline" size="sm"><Link to="/company/verification">Company verification</Link></Button>}
              {user.role === 'admin' && <Button asChild variant="outline" size="sm"><Link to="/admin">Admin: verification & fraud</Link></Button>}
            </div>
            {user.role !== 'engineer' && (
              <p className="text-xs text-muted-foreground">Pages like Company verification and Admin also require the matching demo role in the role switcher, since navigation is shared with the demo.</p>
            )}
          </Card>
          <MyFlags />
        </>
      ) : (
        <AuthForms />
      )}
    </div>
  )
}
