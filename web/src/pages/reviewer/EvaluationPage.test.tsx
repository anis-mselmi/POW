import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import EvaluationPage from './EvaluationPage'

const detail = {
  id: 8, challenge_id: 2, challenge_title: 'Fix a React authentication flow', engineer_name: 'Mei Lin', engineer_id: 4, status: 'under-review',
  pr_url: 'https://github.com/org/repo/pull/18', repo_url: '', figma_url: '', explanation: 'Route loader guard.', supporting_links: [],
  evidence_checks: [], evaluations: [], rubric_keys: ['correctness', 'code_quality', 'problem_solving', 'testing', 'documentation', 'communication'],
  engineer_headline: 'Frontend engineer', milestones: [{ id: 1, position: 0, title: 'Reproduce the bugs', done: true }],
  history: [{ status: 'submitted', actor_name: 'Mei Lin', note: '', at: new Date().toISOString() }],
  quiz_attempts: [{ score: 83, passed: true, submitted_at: new Date().toISOString() }],
  certificate_id: null, certificate_issued_at: null, can_issue_certificate: false,
}

const route = { path: '/reviewer/submissions/:id', route: '/reviewer/submissions/8' }

describe('EvaluationPage (API)', () => {
  it('says when the rules backend has no draft, and submits the reviewer’s own scores', async () => {
    let body: { scores: Record<string, number>; decision: string } | null = null
    mockApi({
      'GET /api/reviewer/submissions/8': { body: detail },
      'GET /api/submissions/8/draft': { body: { submission_id: 8, draft: null, confidence: null, source: 'rules', ai_label: 'Rules', model_version: 'rules-1', reason: 'the rules predictor does not draft scores' } },
      'POST /api/reviewer/submissions/8/evaluation': async (request) => {
        body = await request.json()
        return { body: { id: 1, reviewer_name: 'Rafael', scores: {}, percent: 80, feedback: '', decision: 'accepted', recommend_interview: false, created_at: new Date().toISOString() } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<EvaluationPage />, route)
    expect(await screen.findByText(/No draft for this submission: the rules predictor does not draft scores/)).toBeInTheDocument()
    expect(screen.getByText('Best score 83%')).toBeInTheDocument()
    await user.click(screen.getByRole('radiogroup', { name: 'Testing' }).querySelectorAll('button')[4])
    await user.type(screen.getByLabelText('Written feedback'), 'Solid tests and a clear write-up.')
    await user.click(screen.getByRole('button', { name: /Accept contribution/ }))
    await user.click(await screen.findByRole('button', { name: 'Accept contribution' }))
    await waitFor(() => expect(body).not.toBeNull())
    expect(body!.decision).toBe('accepted')
    expect(body!.scores).toEqual({ correctness: 3, code_quality: 3, problem_solving: 3, testing: 5, documentation: 3, communication: 3 })
  })

  it('copies an AI draft into the rubric and requires the reviewer to confirm the scores are theirs', async () => {
    mockApi({
      'GET /api/reviewer/submissions/8': { body: detail },
      'GET /api/submissions/8/draft': {
        body: { submission_id: 8, draft: { correctness: 80, code_quality: 60, problem_solving: 100, testing: 40, documentation: 60, communication: 80 }, confidence: 0.6, source: 'model', ai_label: 'AI', model_version: 'pow-score-test', reason: null },
      },
    })
    const user = userEvent.setup()
    renderRoute(<EvaluationPage />, route)
    await user.click(await screen.findByRole('button', { name: 'Use as a starting point' }))
    expect(screen.getByRole('radiogroup', { name: 'Testing' }).querySelector('[aria-checked="true"]')).toHaveTextContent('2')
    await user.type(screen.getByLabelText('Written feedback'), 'Checked against the PR myself.')
    await user.click(screen.getByRole('button', { name: /Accept contribution/ }))
    const confirm = await screen.findByRole('button', { name: 'Accept contribution' })
    expect(confirm).toBeDisabled()
    await user.click(screen.getByText(/I checked every score myself/))
    expect(confirm).toBeEnabled()
  })
})
