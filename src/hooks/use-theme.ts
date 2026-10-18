import { useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/app-store'

const query = '(prefers-color-scheme: dark)'

function subscribe(cb: () => void) {
  const mql = window.matchMedia?.(query)
  mql?.addEventListener('change', cb)
  return () => mql?.removeEventListener('change', cb)
}

const getSystemDark = () => window.matchMedia?.(query).matches ?? false

export function useResolvedTheme(): 'light' | 'dark' {
  const theme = useAppStore((s) => s.theme)
  const systemDark = useSyncExternalStore(subscribe, getSystemDark, () => false)
  return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
}

export function useApplyTheme() {
  const resolved = useResolvedTheme()
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])
}
