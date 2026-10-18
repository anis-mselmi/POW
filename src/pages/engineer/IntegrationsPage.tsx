import { useMemo, useState } from 'react'
import { ExternalLink, Info, Link2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useCurrentEngineer } from '@/hooks/use-session'
import { isProviderUrl, providerExample } from '@/lib/validation'
import { formatDate } from '@/lib/format'
import type { Integration, IntegrationProvider } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader, PrototypeNotice } from '@/components/shared/Blocks'
import { Pill } from '@/components/shared/Pill'
import { PROVIDER_ICON } from '@/components/brand/provider-icons'
import { isLive } from '@/services/api'
import { LiveIntegrations } from './LiveIntegrations'

const PROVIDERS: { id: IntegrationProvider; name: string; purpose: string }[] = [
  { id: 'github', name: 'GitHub', purpose: 'Link your profile so reviewers can browse public repositories and pull requests.' },
  { id: 'gitlab', name: 'GitLab', purpose: 'Link a GitLab profile for merge requests and self-hosted work.' },
  { id: 'figma', name: 'Figma', purpose: 'Share your Figma community profile or design files for design challenges.' },
  { id: 'linkedin', name: 'LinkedIn', purpose: 'Give recruiters a pointer to your professional history.' },
]

function ProviderCard({ provider, integration }: { provider: (typeof PROVIDERS)[number]; integration?: Integration }) {
  const link = useAppStore((s) => s.linkIntegration)
  const unlink = useAppStore((s) => s.unlinkIntegration)
  const [url, setUrl] = useState(integration?.url ?? '')
  const [error, setError] = useState<string>()
  const Icon = PROVIDER_ICON[provider.id]
  const linked = !!integration?.linked

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!isProviderUrl(provider.id, url.trim())) {
      setError(`Expected format: ${providerExample(provider.id)}`)
      return
    }
    const res = link(provider.id, url.trim())
    if (res.ok) {
      setError(undefined)
      toast.success(`${provider.name} link saved`, { description: 'Marked as linked in this demo — ownership is not verified.' })
    } else setError(res.error)
  }

  return (
    <Card className="gap-4 p-5">
      <div className="flex items-start gap-3">
        <div className="grid size-10 place-items-center rounded-lg border bg-background"><Icon className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold">
            {provider.name}
            {linked ? <Pill tone="neutral" dot>Linked (demo)</Pill> : <Pill>Not linked</Pill>}
          </div>
          <p className="text-sm text-muted-foreground">{provider.purpose}</p>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-1.5" noValidate>
        <Label htmlFor={`url-${provider.id}`} className="sr-only">{provider.name} URL</Label>
        <div className="flex gap-2">
          <Input id={`url-${provider.id}`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={providerExample(provider.id)} aria-invalid={!!error} />
          <Button type="submit" variant={linked ? 'outline' : 'default'}><Link2 /> {linked ? 'Update' : 'Link'}</Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </form>
      {linked && integration && (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Linked {integration.linkedAt ? formatDate(integration.linkedAt) : ''}</span>
            <a href={integration.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline">Open profile <ExternalLink className="size-3" /></a>
          </div>
          <dl className="grid grid-cols-2 gap-2">
            {integration.metadata.map((m) => (
              <div key={m.label}>
                <dt className="text-[11px] text-muted-foreground">{m.label}</dt>
                <dd className="text-sm font-medium">{m.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] text-muted-foreground">Sample metadata for demonstration — no provider API was called.</p>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { unlink(provider.id); toast('Link removed') }}><Unlink /> Unlink</Button>
        </div>
      )}
    </Card>
  )
}

function DemoIntegrations() {
  const engineer = useCurrentEngineer()
  const all = useAppStore((s) => s.integrations)
  const mine = useMemo(() => all.filter((i) => i.engineerId === engineer?.id), [all, engineer])

  return (
    <>
      <PrototypeNotice className="mb-6">
        <strong>Demo mode — simulated.</strong> No OAuth authorization happens here and entering a URL does not prove you own the account. “Linked (demo)” only means the URL passed a format check and was saved in this browser. Live mode uses real GitHub, Figma and LinkedIn OAuth.
      </PrototypeNotice>
      <div className="grid gap-4 md:grid-cols-2">
        {PROVIDERS.map((p) => <ProviderCard key={p.id} provider={p} integration={mine.find((i) => i.provider === p.id)} />)}
      </div>
      <div className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5" /> Linked URLs are also added to your demo profile and portfolio.
      </div>
    </>
  )
}

export default function IntegrationsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Integrations"
        title="Connected profiles"
        description={isLive ? 'Authorize read-only access so SkillBridge can import and check your contribution evidence.' : 'Point companies to the places your work lives.'}
      />
      {isLive ? <LiveIntegrations /> : <DemoIntegrations />}
    </div>
  )
}
