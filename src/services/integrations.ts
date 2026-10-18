import { api } from './api'

export type ProviderId = 'github' | 'figma' | 'linkedin'
export type LiveIntegrationStatus = 'connected' | 'expired' | 'revoked' | 'disconnected' | 'unavailable'

export interface LiveIntegration {
  provider: ProviderId
  label: string
  configured: boolean
  requestedScopes: string
  status: LiveIntegrationStatus
  account: {
    username: string | null
    displayName: string | null
    profileUrl: string | null
    scopes: string
    connectedAt: string
    lastSyncedAt: string | null
    metadata: {
      publicRepos?: number
      followers?: number
      topLanguages?: { language: string; repositories: number }[]
      repositories?: { name: string; url: string; language: string | null; stars: number; pushedAt: string }[]
      pullRequests?: { title: string; url: string; repository: string; state: string; createdAt: string }[]
      commits?: { sha: string; url: string; repository: string; message: string; date: string }[]
      emailVerifiedByLinkedIn?: boolean
      note?: string
    }
  } | null
  manualUrl: { url: string; updated_at: string } | null
}

export const integrationsApi = {
  list: () => api<{ integrations: LiveIntegration[] }>('/api/integrations'),
  /** OAuth starts with a top-level navigation so the provider can show its consent screen. */
  connect: (p: ProviderId) => window.location.assign(`/api/integrations/${p}/connect`),
  sync: (p: ProviderId) => api(`/api/integrations/${p}/sync`, { method: 'POST', body: {} }),
  disconnect: (p: ProviderId) => api(`/api/integrations/${p}/disconnect`, { method: 'POST', body: {} }),
  setLinkedinUrl: (url: string) => api('/api/integrations/linkedin/manual-url', { method: 'PUT', body: { url } }),
  clearLinkedinUrl: () => api('/api/integrations/linkedin/manual-url', { method: 'DELETE', body: {} }),
}

export const OAUTH_ERRORS: Record<string, string> = {
  invalid_state: 'The authorization response could not be validated (expired or tampered state). Please try again.',
  missing_state: 'The authorization response was missing its state parameter.',
  access_denied: 'You declined the authorization request.',
  authorization_failed: 'The provider rejected the authorization. Check the app credentials and redirect URI.',
  provider_error: 'The provider could not be reached. Try again shortly.',
  account_already_linked: 'That account is already linked to a different SkillBridge user. This attempt was recorded for review.',
}
