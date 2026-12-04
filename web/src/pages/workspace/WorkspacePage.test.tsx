import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import WorkspacePage from './WorkspacePage'
import SubmissionPage from './SubmissionPage'

const challenge = {
  id: 5, title: 'Fix a React authentication flow', summary: '', company: { id: 1, name: 'NovaGrid', verified: true, synthetic: true },
  field: 'Frontend', category: 'hiring', difficulty: 'intermediate', technologies: ['React'], estimated_hours: 6, max_effort_hours: 8,
  compensation: { type: 'paid', amount: '300.00', currency: 'EUR' }, deadline: new Date(Date.now() + 86_400_000).toISOString(),
  recruitment_opportunity: false, status: 'published', applicants: 1, description: 'Fix the session flow.', requirements: ['React'],
  evaluation_criteria: ['Tests'], submission_instructions: ['Open a PR'], milestones: [], reference_repo: '', reference_figma: '',
  quiz: { quiz_id: 'quiz-react', topic: 'React', time_limit_seconds: 600, passing_score: 70, max_attempts: 3, question_count: 6 },
  my_state: {
    stage: 'qualified', applied: true, application_status: 'qualified', attempts: 1, passed: true, best_score: 100,
    attempts_remaining: 0, retake_reason: null, can_apply: false, can_take_quiz: false, can_enter_workspace: true, is_open: true,
  },
  can_edit: false,
}

const submission = {
  id: 11, status: 'accepted', pr_url: 'https://github.com/org/repo/pull/3', repo_url: '', figma_url: '', explanation: 'Route loader guard.',
  supporting_links: [], milestones_done: [21], submitted_at: new Date().toISOString(),
  history: [{ status: 'submitted', actor_name: 'Yasmine Ben Ali', note: '', at: new Date().toISOString() }], evidence_checks: [],
}

function workspace(overrides: Record<string, unknown> = {}) {
  return {
    challenge_id: 5, title: challenge.title, reference_repo: '', reference_figma: '',
    milestones: [{ id: 21, position: 0, title: 'Reproduce the bugs', done: true }, { id: 22, position: 1, title: 'Fix route guarding', done: false }],
    submission: null, editable: true, can_submit: true, evaluations: [], certificate_id: null, ...overrides,
  }
}

describe('WorkspacePage (API)', () => {
  it('toggles a milestone on the server', async () => {
    const api = mockApi({
      'GET /api/challenges/5': { body: challenge },
      'GET /api/challenges/5/workspace': { body: workspace() },
      'PUT /api/challenges/5/milestones/22': { body: workspace() },
    })
    const user = userEvent.setup()
    renderRoute(<WorkspacePage />, { path: '/workspace/:challengeId', route: '/workspace/5' })
    expect(await screen.findByText('50% complete')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fix route guarding' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT' && c.url.endsWith('/milestones/22'))).toBe(true))
  })

  it('shows reviewer feedback with the rubric and the certificate link', async () => {
    mockApi({
      'GET /api/challenges/5': { body: challenge },
      'GET /api/challenges/5/workspace': {
        body: workspace({
          submission,
          editable: false,
          can_submit: false,
          certificate_id: 'POW-2026-0401',
          evaluations: [{ id: 1, reviewer_name: 'Rafael Costa', scores: { correctness: 5, code_quality: 4, problem_solving: 5, testing: 4, documentation: 5, communication: 5 }, percent: 93, feedback: 'Clean and well tested.', decision: 'accepted', recommend_interview: true, created_at: new Date().toISOString() }],
        }),
      },
    })
    renderRoute(<WorkspacePage />, { path: '/workspace/:challengeId', route: '/workspace/5' })
    expect(await screen.findByText('Clean and well tested.')).toBeInTheDocument()
    expect(screen.getByText('Rafael Costa')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View certificate POW-2026-0401/ })).toHaveAttribute('href', '/certificates/POW-2026-0401')
    expect(screen.getByText(/Submission locked while final/)).toBeInTheDocument()
  })
})

describe('SubmissionPage (API)', () => {
  it('validates, then submits the draft fields to the API', async () => {
    let body: unknown = null
    mockApi({
      'GET /api/challenges/5': { body: challenge },
      'GET /api/challenges/5/workspace': { body: workspace() },
      'POST /api/challenges/5/submission/submit': async (request) => {
        body = await request.json()
        return { body: { ...submission, status: 'submitted' } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<SubmissionPage />, { path: '/workspace/:challengeId/submit', route: '/workspace/5/submit', extra: [{ path: '/workspace/:challengeId', element: <h1>Workspace</h1> }] })
    await user.type(await screen.findByLabelText(/GitHub pull request URL/), 'not-a-url')
    await user.type(screen.getByLabelText('Technical explanation'), 'Moved guarding into a route loader and de-duplicated token refresh.')
    await user.click(screen.getByRole('button', { name: /Submit for review/ }))
    expect(await screen.findByText(/Enter a GitHub pull request URL/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText(/GitHub pull request URL/))
    await user.type(screen.getByLabelText(/GitHub pull request URL/), 'https://github.com/org/repo/pull/3')
    await user.click(screen.getByRole('button', { name: /Submit for review/ }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    expect(await screen.findByRole('heading', { name: 'Workspace' })).toBeInTheDocument()
    expect(body).toEqual({ pr_url: 'https://github.com/org/repo/pull/3', repo_url: '', figma_url: '', explanation: 'Moved guarding into a route loader and de-duplicated token refresh.', supporting_links: [] })
  })
})
