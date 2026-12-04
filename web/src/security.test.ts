import { describe, expect, it } from 'vitest'
import vercelJson from '../../vercel.json?raw'
import indexHtml from '../index.html?raw'
import themeJs from '../public/theme.js?raw'
import uiStore from './store/ui-store.ts?raw'

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

const vercel = JSON.parse(vercelJson) as VercelConfig
const globalHeaders = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? []
const header = (key: string): string => globalHeaders.find((h) => h.key === key)?.value ?? ''

describe('production security headers', () => {
  it('ships a CSP without inline or eval script sources', () => {
    const csp = header('Content-Security-Policy')
    const scriptSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) ?? ''
    expect(scriptSrc).toBe("script-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("connect-src 'self'")
  })

  it('sets HSTS, frame and permission headers', () => {
    expect(header('Strict-Transport-Security')).toContain('max-age=31536000')
    expect(header('X-Frame-Options')).toBe('DENY')
    expect(header('Permissions-Policy')).toContain('camera=()')
  })

  it('keeps index.html free of inline scripts so the CSP holds', () => {
    const html = indexHtml
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)]
    expect(inline).toHaveLength(0)
  })

  it('reads the theme from the same storage key the UI store writes', () => {
    const store = uiStore
    const key = /name: '([^']+)'/.exec(store)?.[1]
    expect(key).toBeTruthy()
    expect(themeJs).toContain(`localStorage.getItem('${key}')`)
  })
})
