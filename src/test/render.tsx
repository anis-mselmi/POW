import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TooltipProvider } from '@/components/ui/tooltip'

export function renderRoute(ui: ReactElement, { path = '/', route = '/', extra = [] }: { path?: string; route?: string; extra?: { path: string; element: ReactElement }[] } = {}) {
  return render(
    <TooltipProvider>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
          {extra.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
        </Routes>
      </MemoryRouter>
    </TooltipProvider>,
  )
}
