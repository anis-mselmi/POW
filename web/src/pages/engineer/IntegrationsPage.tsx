import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/shared/Blocks'
import { FigmaIcon, GithubIcon, LinkedinIcon } from '@/components/brand/BrandIcons'
import {
  callbackMessage,
  connectUrl,
  useDemoConnect,
  useDisconnectIntegration,
  useIntegrations,
  useSyncIntegration,
  type Integration,
  type ProviderId,
} from '@/api/integrations'

const ICONS: Record<ProviderId, typeof GithubIcon> = { github: GithubIcon, figma: FigmaIcon, linkedin: LinkedinIcon }

const PURPOSE: Record<ProviderId, string> = {
  github: 'Reviewers see whether a submitted pull request was opened by your account (compared by GitHub account id).',
  figma: 'POW reads file metadata with your permission and counts versions saved by your account.',
  linkedin: 'OpenID Connect identity only: your name and whether LinkedIn verified your email.',
}

const STATUS_LABEL: Record<Integration['status'], string> = {
  connected: 'Connected',
  expired: 'Expired — reconnect',
  revoked: 'Revoked — reconnect',
  disconnected: 'Not connected',
  unavailable: 'Not available yet',
}

function IntegrationRow({ item }: { item: Integration }) {
  const provider = item.provider as ProviderId
  const Icon = ICONS[provider] ?? GithubIcon
  const sync = useSyncIntegration()
  const disconnect = useDisconnectIntegration()
  const demoConnect = useDemoConnect()
  const linked = item.account !== null && item.account !== undefined
  const demoAccount = linked && item.account?.demo === true
  const needsReconnect = item.status === 'expired' || item.status === 'revoked'
  return (
    <li className="flex flex-col gap-3 border-b py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{item.label}</span>
            <Badge variant={item.status === 'connected' ? 'default' : 'outline'}>{demoAccount ? 'Connected (demo)' : STATUS_LABEL[item.status]}</Badge>
            {item.mode === 'demo' && !linked ? <Badge variant="outline">Demo mode</Badge> : null}
          </div>
          {linked && item.account ? (
            <p className="text-sm">
              {item.account.profile_url ? (
                <a className="underline underline-offset-4" href={item.account.profile_url} target="_blank" rel="noreferrer">
                  @{item.account.username || item.account.display_name}
                </a>
              ) : (
                <span>{item.account.display_name || item.account.username}</span>
              )}
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">{PURPOSE[provider]}</p>
          {item.mode === 'demo' ? (
            <p className="text-xs text-muted-foreground">
              Demo mode: no real {item.label} account is linked and nothing is read from {item.label}. Authorship stays <span className="font-medium">unverified</span> for reviewers.
            </p>
          ) : null}
          {item.configured ? <p className="text-xs text-muted-foreground">Requested access: {item.requested_scopes}</p> : null}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {item.status === 'connected' ? (
          <>
            <Button size="sm" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate(provider, { onError: (e) => toast.error(e.message) })}>
              Refresh
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disconnect.isPending}
              onClick={() =>
                disconnect.mutate(provider, {
                  onSuccess: () => toast.success(demoAccount ? `${item.label} demo connection removed` : `${item.label} disconnected and authorization revoked`),
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              Disconnect
            </Button>
          </>
        ) : item.configured ? (
          <Button size="sm" asChild>
            <a href={connectUrl(provider)}>{needsReconnect ? 'Reconnect' : 'Connect'}</a>
          </Button>
        ) : item.mode === 'demo' ? (
          <Button
            size="sm"
            disabled={demoConnect.isPending}
            onClick={() =>
              demoConnect.mutate(provider, {
                onSuccess: () => toast.success(`${item.label} connected (demo)`),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Connect (demo)
          </Button>
        ) : null}
      </div>
    </li>
  )
}

export default function IntegrationsPage() {
  const [params, setParams] = useSearchParams()
  const integrations = useIntegrations()
  const message = useMemo(() => callbackMessage(params), [params])

  useEffect(() => {
    if (!message) return
    if (message.tone === 'success') toast.success(message.text, { id: 'integration-callback' })
    else toast.error(message.text, { id: 'integration-callback' })
    setParams({}, { replace: true })
  }, [message, setParams])

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Account" title="Connected accounts" description="Connections that let POW verify who authored submitted work." />
      <Card className="gap-0 p-6">
        <p className="pb-2 text-sm text-muted-foreground">
          Tokens are stored encrypted and are never shown to anyone. Without a connection, POW still checks that public links in your submissions are reachable and marks authorship as{' '}
          <span className="font-medium text-foreground">unverified</span> for the reviewer.
        </p>
        {integrations.isPending ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : integrations.isError ? (
          <p className="py-4 text-sm text-destructive">Could not load your connections: {integrations.error.message}</p>
        ) : (
          <ul>
            {integrations.data.map((item) => (
              <IntegrationRow key={item.provider} item={item} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
