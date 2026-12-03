import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

const isBrowserEnv = typeof window !== 'undefined'

// Node 25+ exposes a non-functional global localStorage that shadows jsdom's; use an in-memory Storage.
class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value))
  }
}
if (isBrowserEnv && typeof globalThis.localStorage?.setItem !== 'function') {
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
}

afterEach(() => {
  if (!isBrowserEnv) return
  cleanup()
  localStorage.clear()
})

if (isBrowserEnv && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (isBrowserEnv && !('ResizeObserver' in window)) (window as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO
if (isBrowserEnv && !Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
if (isBrowserEnv && !Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false
if (isBrowserEnv && !Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {}
