import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { ThemePreference } from '@/types'

interface UiState {
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
}

/** UI-only state kept in the browser. Product data always comes from the API. */
export const useUiStore = create<UiState>()(
  persist((set) => ({ theme: 'system', setTheme: (theme) => set({ theme }) }), { name: 'pow-ui', storage: createJSONStorage(() => localStorage) }),
)
