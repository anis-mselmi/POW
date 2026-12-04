import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import MarketplacePage from './MarketplacePage'

const engineer = { id: 1, email: 'yasmine@demo.pow.example', name: 'Yasmine Ben Ali', roles: ['engineer'] }

function card(id: number, title: string, technologies: string[], difficulty = 'intermediate') {
  return {
    id,
    title,
    summary: `${title} summary`,
    company: { id: 1, name: 'NovaGrid Systems', verified: true, synthetic: true },
    field: 'Backend',
    category: 'paid',
    difficulty,
    technologies,
    estimated_hours: 6,
    max_effort_hours: 8,
    compensation: { type: 'paid', amount: '300.00', currency: 'EUR' },
    deadline: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    recruitment_opportunity: false,
    status: 'published',
    applicants: 4,
  }
}

const CARDS = [card(1, 'Debug a Docker deployment', ['Docker', 'Linux']), card(2, 'Fix a React authentication flow', ['React', 'TypeScript'])]

function match(id: number, score: number) {
  return {
    challenge_id: id,
    title: '',
    company_name: '',
    score,
    eligible: true,
    reasons: ['Matches React and TypeScript'],
    missing_skills: ['Linux'],
    source: 'rules',
    ai_label: 'Rules',
    note: 'Relevance, not a hiring prediction.',
    session_id: 'f2b4f1c2-1111-4c4c-8888-123456789abc',
  }
}

function listRoute(request: Request) {
  const q = new URL(request.url).searchParams.get('q') ?? ''
  return { body: CARDS.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())) }
}

describe('MarketplacePage (API)', () => {
  it('sends filters to the API and shows the match ring, Rules label, reasons and missing skills', async () => {
    const api = mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges': listRoute,
      'GET /api/challenges/saved': { body: { ids: [] } },
      'GET /api/matches': { body: [match(2, 82), match(1, 40)] },
    })
    const user = userEvent.setup()
    renderRoute(<MarketplacePage />)
    expect(await screen.findByText('2 challenges', { exact: false })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: '82% match' })).toBeInTheDocument()
    expect(screen.getAllByText('Matches React and TypeScript')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Linux').length).toBeGreaterThan(0)
    expect(screen.getByText('Relevance, not a hiring prediction.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search challenges'), 'docker')
    await user.click(screen.getByRole('button', { name: 'Expert' }))
    await waitFor(() => {
      const last = new URL(api.calls.filter((c) => new URL(c.url).pathname === '/api/challenges').at(-1)!.url)
      expect(last.searchParams.get('q')).toBe('docker')
      expect(last.searchParams.get('difficulty')).toBe('expert')
    })
    expect(await screen.findByRole('link', { name: 'Debug a Docker deployment' })).toBeInTheDocument()
  })

  it('asks for weekly hours when the API cannot rank without them', async () => {
    mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges': listRoute,
      'GET /api/challenges/saved': { body: { ids: [] } },
      'GET /api/matches': { status: 409, body: { error: 'availability_required', message: 'Add weekly hours' } },
    })
    renderRoute(<MarketplacePage />)
    expect(await screen.findByText(/Add the hours you can give each week/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Update profile' })).toHaveAttribute('href', '/engineer/profile')
  })

  it('saves a challenge through the API', async () => {
    const api = mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges': listRoute,
      'GET /api/challenges/saved': { body: { ids: [2] } },
      'GET /api/matches': { body: [] },
      'PUT /api/challenges/1/saved': { body: { challenge_id: 1, saved: true } },
    })
    const user = userEvent.setup()
    renderRoute(<MarketplacePage />)
    expect(await screen.findByText('Saved (1)')).toBeInTheDocument()
    const docker = (await screen.findByRole('link', { name: 'Debug a Docker deployment' })).closest('[data-slot="card"]') as HTMLElement
    await user.click(within(docker).getByRole('button', { name: 'Save challenge' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT' && new URL(c.url).pathname === '/api/challenges/1/saved')).toBe(true))
  })
})
