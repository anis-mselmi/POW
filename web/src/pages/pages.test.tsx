import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import { RequireRole } from '@/components/layout/Guards'
import ChallengeFormPage from './company/ChallengeFormPage'
import LoginPage from './auth/LoginPage'
import VerifyPage from './certificates/VerifyPage'

describe('Role guards', () => {
  it('blocks the wrong role and offers a one-click switch', async () => {
    const rafael = { id: 7, email: 'rafael@novagrid.example', name: 'Rafael Costa', roles: ['reviewer'] }
    let current: unknown = { id: 1, email: 'yasmine@demo.pow.example', name: 'Yasmine Ben Ali', roles: ['engineer'] }
    const api = mockApi({
      'GET /api/auth/me': () => ({ body: { user: current } }),
      'GET /api/auth/demo-accounts': { body: [{ email: rafael.email, name: rafael.name, roles: rafael.roles }] },
      'POST /api/auth/demo-login': () => {
        current = rafael
        return { body: { user: rafael } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<RequireRole roles={['reviewer']}><h1>Reviewer area</h1></RequireRole>)
    expect(await screen.findByText(/This view is for Company Reviewer accounts/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /Continue as Rafael Costa/ }))
    expect(await screen.findByRole('heading', { name: 'Reviewer area' })).toBeInTheDocument()
    expect(api.calls.map((c) => new URL(c.url).pathname)).toContain('/api/auth/demo-login')
  })
})

describe('LoginPage', () => {
  it('shows the server error, then signs in with email and password', async () => {
    mockApi({
      'POST /api/auth/login': async (request) =>
        ((await request.json()) as { email: string }).email === 'nadia@novagrid.example'
          ? { body: { user: { id: 3, email: 'nadia@novagrid.example', name: 'Nadia Karimi', roles: ['company'] } } }
          : { status: 401, body: { error: 'bad_credentials', message: 'Incorrect email or password' } },
    })
    const user = userEvent.setup()
    renderRoute(<LoginPage />, { path: '/login', route: '/login', extra: [{ path: '/company', element: <h1>Company home</h1> }] })
    await user.type(screen.getByLabelText('Email'), 'nobody@example.com')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: /^Sign in/ }))
    expect(await screen.findByText('Incorrect email or password')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Email'))
    await user.type(screen.getByLabelText('Email'), 'nadia@novagrid.example')
    await user.click(screen.getByRole('button', { name: /^Sign in/ }))
    expect(await screen.findByRole('heading', { name: 'Company home' })).toBeInTheDocument()
  })
})

describe('ChallengeFormPage (API)', () => {
  it('shows validation errors, then publishes a sample challenge through the API', async () => {
    let body: { title: string; publish: boolean; quiz_id: string; milestones: string[] } | null = null
    mockApi({
      'GET /api/company/overview': { body: { company_name: 'NovaGrid Systems', published: 0, active_applications: 0, pending_qualification: 0, in_review: 0, review_queue: 0, shortlisted: 0, open_invitations: 0, funnel: [], per_challenge: [], activity: [] } },
      'GET /api/quizzes': { body: [{ id: 'quiz-react', topic: 'React', title: 'React qualification', question_count: 6 }] },
      'POST /api/fraud/challenge-check': { body: [] },
      'POST /api/company/challenges': async (request) => {
        body = await request.json()
        return { body: { id: 42 } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<ChallengeFormPage />, { path: '/company/challenges/new', route: '/company/challenges/new', extra: [{ path: '/company/challenges', element: <h1>Manage</h1> }] })
    await user.click(await screen.findByRole('button', { name: /Publish challenge/ }))
    expect(await screen.findByText('Title should be at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('Select a qualification quiz')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Fill with sample/ }))
    await user.click(screen.getByRole('button', { name: /Publish challenge/ }))
    expect(await screen.findByRole('heading', { name: 'Manage' })).toBeInTheDocument()
    expect(body).toMatchObject({ title: 'Build a real-time grid alerts panel', publish: true, quiz_id: 'quiz-react' })
    expect(body!.milestones.length).toBeGreaterThan(1)
  })
})

describe('VerifyPage (API)', () => {
  it('shows a server-verified record and flags demo data', async () => {
    const api = mockApi({
      'GET /api/verify/POW-2026-0401': {
        body: { valid: true, reason: null, public_id: 'POW-2026-0401', challenge_title: 'Optimize a Spring Boot REST API', company_name: 'NovaGrid Systems', engineer_name: 'Lucas Moreau', reviewer_name: 'Rafael Costa', overall_score: 93, issued_at: '2026-12-04T10:00:00Z', summary: 'Cut p95 latency.', technologies: ['Java'], synthetic: true },
      },
    })
    renderRoute(<VerifyPage />, { path: '/verify/:certificateId', route: '/verify/POW-2026-0401?code=abc123' })
    expect(await screen.findByText(/Valid certificate · verified by the POW server/)).toBeInTheDocument()
    expect(screen.getByText('Lucas Moreau')).toBeInTheDocument()
    expect(screen.getByText(/Demo record from seeded data/)).toBeInTheDocument()
    expect(new URL(api.calls[0].url).searchParams.get('code')).toBe('abc123')
  })
  it('explains a code mismatch', async () => {
    mockApi({ 'GET /api/verify/POW-2026-0401': { body: { valid: false, reason: 'code_mismatch' } } })
    renderRoute(<VerifyPage />, { path: '/verify/:certificateId', route: '/verify/POW-2026-0401' })
    expect(await screen.findByText(/verification code is missing or does not match/)).toBeInTheDocument()
  })
})
