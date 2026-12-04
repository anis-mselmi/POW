import { describe, expect, it } from 'vitest'
import { callbackMessage, connectUrl } from './integrations'

describe('integration callback messages', () => {
  it('confirms a connection', () => {
    expect(callbackMessage(new URLSearchParams('connected=github'))).toEqual({ tone: 'success', text: 'GitHub connected.' })
  })

  it('explains known errors and falls back for unknown ones', () => {
    expect(callbackMessage(new URLSearchParams('error=account_already_linked'))?.text).toMatch(/already linked/)
    expect(callbackMessage(new URLSearchParams('error=weird'))?.text).toBe('The connection did not complete. Try again.')
    expect(callbackMessage(new URLSearchParams(''))).toBeNull()
  })

  it('sends the browser to the API connect route', () => {
    expect(connectUrl('figma')).toBe('/api/integrations/figma/connect')
  })
})
