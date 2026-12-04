import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute, testQueryClient } from '@/test/render'
import { mockApi } from '@/test/api'
import ChallengeDetailsPage from './ChallengeDetailsPage'

const SESSION = '3f0a2a8e-5b8e-4c6e-9a51-0d4f1f6d2b11'
const engineer = { id: 1, email: 'yasmine@demo.pow.example', name: 'Yasmine Ben Ali', roles: ['engineer'] }
const owner = { id: 2, email: 'nadia@novagrid.example', name: 'Nadia Karimi', roles: ['company'] }

type State = Record<string, unknown> | null

function detail(myState: State, canEdit = false) {
  return {
    id: 5,
    title: 'Fix a React authentication flow',
    summary: 'Users get logged out on refresh.',
    company: { id: 1, name: 'NovaGrid Systems', verified: true, synthetic: true },
    field: 'Frontend',
    category: 'hiring',
    difficulty: 'intermediate',
    technologies: ['React', 'TypeScript'],
    estimated_hours: 6,
    max_effort_hours: 8,
    compensation: { type: 'paid', amount: '300.00', currency: 'EUR' },
    deadline: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    recruitment_opportunity: true,
    status: 'published',
    applicants: 3,
    description: 'Fix the session flow.',
    requirements: ['Pass the React quiz'],
    evaluation_criteria: ['No flash of protected content'],
    submission_instructions: ['Open a PR'],
    milestones: [{ position: 0, title: 'Reproduce the bugs' }],
    reference_repo: '',
    reference_figma: '',
    quiz: { quiz_id: 'quiz-react', topic: 'React', time_limit_seconds: 600, passing_score: 70, max_attempts: 3, question_count: 6 },
    my_state: myState,
    can_edit: canEdit,
  }
}

const notApplied = {
  stage: 'not-applied', applied: false, application_status: null, attempts: 0, passed: false, best_score: null,
  attempts_remaining: 3, retake_reason: null, can_apply: true, can_take_quiz: false, can_enter_workspace: false, is_open: true,
}

const route = { path: '/challenges/:id', route: '/challenges/5' }

describe('ChallengeDetailsPage (API)', () => {
  it('applies with the /matches session that showed the challenge and shows the match explanation', async () => {
    let applied: unknown = null
    mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges/5': { body: detail(notApplied) },
      'GET /api/challenges/saved': { body: { ids: [] } },
      'POST /api/challenges/5/apply': async (request) => {
        applied = await request.json()
        return { body: { challenge_id: 5, status: 'applied' } }
      },
    })
    const client = testQueryClient()
    client.setQueryData(['matches'], {
      status: 'ok',
      items: [{ challenge_id: 5, title: '', company_name: '', score: 77, eligible: true, reasons: ['Matches React'], missing_skills: ['Testing Library'], source: 'rules', ai_label: 'Rules', note: 'Relevance, not a hiring prediction.', session_id: SESSION }],
    })
    const user = userEvent.setup()
    renderRoute(<ChallengeDetailsPage />, { ...route, client })
    expect(await screen.findByRole('heading', { name: 'Fix a React authentication flow' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '77% match' })).toBeInTheDocument()
    expect(screen.getByText('Matches React')).toBeInTheDocument()
    expect(screen.getByText('Testing Library')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Apply to challenge/ }))
    await user.type(screen.getByLabelText('Why are you a good fit?'), 'I fixed this exact bug in a production console.')
    await user.click(screen.getByLabelText(/I have read the scope/))
    await user.click(screen.getByRole('button', { name: 'Submit application' }))
    await waitFor(() => expect(applied).toEqual({ motivation: 'I fixed this exact bug in a production console.', session_id: SESSION }))
  })

  it('applies without a session when the engineer did not come from the matches list', async () => {
    let applied: unknown = null
    mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges/5': { body: detail(notApplied) },
      'GET /api/challenges/saved': { body: { ids: [] } },
      'POST /api/challenges/5/apply': async (request) => {
        applied = await request.json()
        return { body: { challenge_id: 5, status: 'applied' } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<ChallengeDetailsPage />, route)
    expect(await screen.findByText(/shown in the/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Apply to challenge/ }))
    await user.type(screen.getByLabelText('Why are you a good fit?'), 'Twenty plus characters of motivation.')
    await user.click(screen.getByLabelText(/I have read the scope/))
    await user.click(screen.getByRole('button', { name: 'Submit application' }))
    await waitFor(() => expect(applied).toEqual({ motivation: 'Twenty plus characters of motivation.', session_id: null }))
  })

  it('shows the retake reason when the engineer is locked out', async () => {
    mockApi({
      'GET /api/auth/me': { body: { user: engineer } },
      'GET /api/challenges/5': { body: detail({ ...notApplied, stage: 'locked-out', applied: true, application_status: 'applied', attempts: 3, best_score: 50, attempts_remaining: 0, retake_reason: 'You have used all 3 attempts.', can_apply: false }) },
      'GET /api/challenges/saved': { body: { ids: [] } },
    })
    renderRoute(<ChallengeDetailsPage />, route)
    expect(await screen.findByText('You have used all 3 attempts.')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
  })

  it('offers editing to the company that owns the challenge', async () => {
    mockApi({
      'GET /api/auth/me': { body: { user: owner } },
      'GET /api/challenges/5': { body: detail(null, true) },
      'GET /api/challenges/saved': { body: { ids: [] } },
    })
    renderRoute(<ChallengeDetailsPage />, route)
    expect(await screen.findByRole('link', { name: /Edit challenge/ })).toHaveAttribute('href', '/company/challenges/5/edit')
  })
})
