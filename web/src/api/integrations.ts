import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type Integration = components['schemas']['IntegrationOut']
export type ProviderId = 'github' | 'figma' | 'linkedin'

export function useIntegrations() {
  return useQuery({
    queryKey: ['integrations'],
    queryFn: async () => unwrap(await api.GET('/api/integrations')).integrations,
  })
}

export function connectUrl(provider: ProviderId): string {
  return `/api/integrations/${provider}/connect`
}

export function useSyncIntegration() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (provider: ProviderId) => unwrap(await api.POST('/api/integrations/{provider}/sync', { params: { path: { provider } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['integrations'] }),
  })
}

export function useDemoConnect() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (provider: ProviderId) => unwrap(await api.POST('/api/integrations/{provider}/demo-connect', { params: { path: { provider } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['integrations'] }),
  })
}

export function useDisconnectIntegration() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (provider: ProviderId) => unwrap(await api.POST('/api/integrations/{provider}/disconnect', { params: { path: { provider } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['integrations'] }),
  })
}

const LABELS: Record<string, string> = { github: 'GitHub', figma: 'Figma', linkedin: 'LinkedIn' }

const ERRORS: Record<string, string> = {
  access_denied: 'You cancelled the authorization.',
  invalid_state: 'The connection link expired or was opened in another session. Try again.',
  missing_state: 'The connection link was incomplete. Try again.',
  authorization_failed: 'The provider rejected the authorization. Try again.',
  provider_error: 'The provider is not responding. Try again later.',
  provider_unconfigured: 'This connection is not configured on this server yet.',
  account_already_linked: 'That account is already linked to another POW user. An admin will review it.',
  sign_in_required: 'Sign in as an engineer to connect accounts.',
}

export function callbackMessage(params: URLSearchParams): { tone: 'success' | 'error'; text: string } | null {
  const connected = params.get('connected')
  if (connected) return { tone: 'success', text: `${LABELS[connected] ?? 'Account'} connected.` }
  const error = params.get('error')
  if (error) return { tone: 'error', text: ERRORS[error] ?? 'The connection did not complete. Try again.' }
  return null
}
