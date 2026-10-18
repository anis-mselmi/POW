import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ExternalLink, GitCommitHorizontal, GitPullRequest, Loader2, RefreshCw, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { useLiveSession } from '@/services/live-session'
import { integrationsApi, OAUTH_ERRORS, type LiveIntegration } from '@/services/integrations'
import { formatDate, timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/shared/Blocks'
import { PROVIDER_ICON } from '@/components/brand/provider-icons'

const STATE_COPY: Record<LiveIntegration['status'], { label: string; tone: string; text: string }> = {
  connected: { label: 'Connected · authenticated', tone: 'bg-teal text-teal-foreground', text: 'Authorized through the provider’s OAuth flow. Tokens are encrypted on the server and never sent to your browser.' },
  expired: { label: 'Authorization expired', tone: 'bg-warning text-white', text: 'The provider token expired. Reconnect to keep importing evidence.' },
  revoked: { label: 'Authorization revoked', tone: 'bg-destructive text-white', text: 'The provider rejected the stored token (revoked or permissions changed). Reconnect if you still want to link it.' },
  disconnected: { label: 'Not connected', tone: 'border border-foreground/30 text-foreground', text: 'Connect to authorize read-only access.' },
  unavailable: { label: 'Connection unavailable', tone: 'border border-dashed border-foreground/30 text-muted-foreground', text: 'OAuth credentials for this provider are not configured on this server. No connection is simulated.' },
}

const ENV_HINT = { github: 'GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET', figma: 'FIGMA_CLIENT_ID / FIGMA_CLIENT_SECRET', linkedin: 'LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET' }

function GithubEvidence({ meta }: { meta: NonNullable<LiveIntegration['account']>['metadata'] }) {
  return (
    <div className="space-y-4 border-t pt-4 text-sm">
      {meta.topLanguages && meta.topLanguages.length > 0 && (
        <div>
          <div className="eyebrow mb-1.5">Languages in your public repositories</div>
          <div className="flex flex-wrap gap-1.5">
            {meta.topLanguages.map((l) => (
              <span key={l.language} className="rounded-[3px] border px-1.5 py-0.5 font-mono text-xs">
                {l.language} <span className="text-muted-foreground">×{l.repositories}</span>
              </span>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Recorded as “GitHub repository language” evidence — it strengthens matching for skills you also list, but never adds skills to your profile.</p>
        </div>
      )}
      {meta.pullRequests && meta.pullRequests.length > 0 && (
        <div>
          <div className="eyebrow mb-1.5">Recent pull requests</div>
          <ul className="space-y-1">
            {meta.pullRequests.slice(0, 6).map((p) => (
              <li key={p.url} className="flex items-baseline gap-2">
                <GitPullRequest className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />
                <a href={p.url} target="_blank" rel="noreferrer noopener" className="min-w-0 truncate hover:underline">{p.title}</a>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{p.repository} · {p.state}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {meta.commits && meta.commits.length > 0 && (
        <div>
          <div className="eyebrow mb-1.5">Recent commits</div>
          <ul className="space-y-1">
            {meta.commits.slice(0, 5).map((c) => (
              <li key={c.url} className="flex items-baseline gap-2">
                <GitCommitHorizontal className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />
                <a href={c.url} target="_blank" rel="noreferrer noopener" className="font-mono text-xs hover:underline">{c.sha}</a>
                <span className="min-w-0 truncate">{c.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!meta.pullRequests?.length && !meta.topLanguages?.length && <p className="text-muted-foreground">No public contribution data imported yet. Use Refresh.</p>}
    </div>
  )
}

function ProviderPanel({ item, reload }: { item: LiveIntegration; reload: () => Promise<void> }) {
  const Icon = PROVIDER_ICON[item.provider]
  const state = STATE_COPY[item.status]
  const [busy, setBusy] = useState<string | null>(null)
  const [url, setUrl] = useState(item.manualUrl?.url ?? '')
  const act = async (label: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(label)
    try {
      await fn()
      toast.success(ok)
      await reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
      await reload()
    } finally {
      setBusy(null)
    }
  }
  const a = item.account
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-start gap-3">
        <Icon className="size-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold">{item.label}</h3>
            <span className={cn('rounded-[3px] px-1.5 py-[3px] text-[11px] font-semibold leading-none', state.tone)}>{state.label}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{state.text}</p>
          {item.status === 'unavailable' && <p className="mt-1 font-mono text-[11px] text-muted-foreground">Server config: {ENV_HINT[item.provider]}</p>}
        </div>
      </div>

      {a && item.status !== 'unavailable' && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">{a.username ? `@${a.username}` : a.displayName}</span>
          {a.profileUrl && (
            <a href={a.profileUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs underline underline-offset-2">
              profile <ExternalLink className="size-3" />
            </a>
          )}
          <span className="text-xs text-muted-foreground">connected {formatDate(a.connectedAt)}{a.lastSyncedAt ? ` · synced ${timeAgo(a.lastSyncedAt)}` : ''}</span>
          <span className="font-mono text-[11px] text-muted-foreground">scopes: {a.scopes || '—'}</span>
        </div>
      )}
      {item.provider === 'linkedin' && a && item.status === 'connected' && (
        <p className="text-sm text-muted-foreground">
          LinkedIn confirmed your name{a.metadata.emailVerifiedByLinkedIn ? ' and a verified email' : ''}. The OpenID Connect product does not share your public profile URL, so none is shown or guessed.
        </p>
      )}
      {item.provider === 'github' && a && item.status === 'connected' && <GithubEvidence meta={a.metadata} />}

      <div className="flex flex-wrap gap-2">
        {(item.status === 'disconnected' || item.status === 'expired' || item.status === 'revoked') && item.configured && (
          <Button onClick={() => integrationsApi.connect(item.provider)}>
            {item.status === 'disconnected' ? 'Connect' : 'Reconnect'} {item.label}
          </Button>
        )}
        {item.status === 'connected' && (
          <Button variant="outline" disabled={busy !== null} onClick={() => act('sync', () => integrationsApi.sync(item.provider), 'Refreshed from provider')}>
            {busy === 'sync' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh
          </Button>
        )}
        {a && (
          <Button variant="ghost" disabled={busy !== null} onClick={() => act('disc', () => integrationsApi.disconnect(item.provider), `${item.label} disconnected and authorization revoked`)}>
            <Unlink /> Disconnect
          </Button>
        )}
      </div>
      {item.status === 'disconnected' && item.configured && <p className="font-mono text-[11px] text-muted-foreground">Requested scopes: {item.requestedScopes}</p>}

      {item.provider === 'linkedin' && (
        <div className="space-y-2 border-t pt-4">
          <div className="flex items-center gap-2">
            <span className="eyebrow">Profile URL</span>
            {item.manualUrl && <span className="rounded-[3px] border border-dashed border-warning/60 px-1.5 py-px text-[10.5px] font-medium text-warning">Provided · not verified</span>}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void act('url', () => integrationsApi.setLinkedinUrl(url.trim()), 'Profile URL saved (unverified)')
            }}
          >
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.linkedin.com/in/your-name" aria-label="LinkedIn profile URL" />
            <Button type="submit" variant="outline" disabled={busy !== null}>Save</Button>
          </form>
          <p className="text-[11px] text-muted-foreground">Entering a URL does not prove you own it. It is shown to recruiters as unverified.</p>
        </div>
      )}
    </Card>
  )
}

export function LiveIntegrations() {
  const user = useLiveSession((s) => s.user)
  const ready = useLiveSession((s) => s.ready)
  const [items, setItems] = useState<LiveIntegration[] | null>(null)
  const [params, setParams] = useSearchParams()

  const reload = useCallback(async () => {
    const r = await integrationsApi.list()
    setItems(r.integrations)
  }, [])

  useEffect(() => {
    if (!user) return
    let alive = true
    integrationsApi
      .list()
      .then((r) => alive && setItems(r.integrations))
      .catch((e: Error) => toast.error(e.message))
    return () => {
      alive = false
    }
  }, [user])

  useEffect(() => {
    const connected = params.get('connected')
    const error = params.get('error')
    if (connected) toast.success(`${connected[0].toUpperCase()}${connected.slice(1)} connected`)
    if (error) toast.error(OAUTH_ERRORS[error] ?? `Connection failed (${error})`)
    if (connected || error) setParams({}, { replace: true })
  }, [params, setParams])

  if (!ready) return null
  if (!user) {
    return <EmptyState title="Sign in to a live account" description="Integrations are linked to a real authenticated account — never to a demo identity." action={<Button asChild><Link to="/account">Open live account</Link></Button>} />
  }
  if (!items) return <Loader2 className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" />
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {items.map((i) => (
        <ProviderPanel key={i.provider} item={i} reload={reload} />
      ))}
    </div>
  )
}
