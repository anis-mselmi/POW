import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import QuizPage from './QuizPage'
import QuizResultsPage from './QuizResultsPage'

const state = {
  stage: 'applied', applied: true, application_status: 'applied', attempts: 0, passed: false, best_score: null,
  attempts_remaining: 3, retake_reason: null, can_apply: false, can_take_quiz: true, can_enter_workspace: false, is_open: true,
}

const challenge = {
  id: 5, title: 'Fix a React authentication flow', summary: '', company: { id: 1, name: 'NovaGrid', verified: true, synthetic: true },
  field: 'Frontend', category: 'hiring', difficulty: 'intermediate', technologies: [], estimated_hours: 6, max_effort_hours: 8,
  compensation: { type: 'paid', amount: '300.00', currency: 'EUR' }, deadline: new Date(Date.now() + 86_400_000).toISOString(),
  recruitment_opportunity: false, status: 'published', applicants: 1, description: '', requirements: [], evaluation_criteria: [],
  submission_instructions: [], milestones: [], reference_repo: '', reference_figma: '',
  quiz: { quiz_id: 'quiz-react', topic: 'React', time_limit_seconds: 600, passing_score: 70, max_attempts: 3, question_count: 2 },
  my_state: state, can_edit: false,
}

const quiz = {
  quiz_id: 'quiz-react', topic: 'React', title: 'React qualification', description: 'Hooks and rendering.', time_limit_seconds: 600,
  passing_score: 70, max_attempts: 3,
  questions: [
    { id: 'q1', type: 'single', prompt: 'Which hook holds state?', code: '', options: [{ id: 'a', text: 'useState' }, { id: 'b', text: 'useRef' }] },
    { id: 'q2', type: 'multiple', prompt: 'Which cause a re-render?', code: '', options: [{ id: 'a', text: 'setState' }, { id: 'b', text: 'Changing a ref' }] },
  ],
}

const submittedAttempt = {
  id: 9, started_at: new Date().toISOString(), deadline_at: new Date(Date.now() + 600_000).toISOString(), submitted_at: new Date().toISOString(),
  score: 50, correct_count: 1, total: 2, passed: false, timed_out: false,
}

describe('QuizPage (API)', () => {
  it('starts an attempt on the server clock and submits every answer with its time', async () => {
    let body: { answers: { question_id: string; selected: string[]; time_ms: number }[] } | null = null
    mockApi({
      'GET /api/challenges/5': { body: challenge },
      'GET /api/challenges/5/quiz': { body: quiz },
      'GET /api/challenges/5/quiz/attempts': { body: [] },
      'POST /api/challenges/5/quiz/attempts': { body: { id: 9, challenge_id: 5, started_at: new Date().toISOString(), deadline_at: new Date(Date.now() + 600_000).toISOString(), submitted: false } },
      'POST /api/quiz-attempts/9/submit': async (request) => {
        body = await request.json()
        return { body: { attempt_id: 9, score: 50, correct_count: 1, total: 2, passed: false, timed_out: false } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<QuizPage />, { path: '/quiz/:challengeId', route: '/quiz/5', extra: [{ path: '/quiz/:challengeId/results', element: <h1>Results</h1> }] })
    await user.click(await screen.findByRole('button', { name: /Start quiz/ }))
    expect(screen.getByRole('timer')).toHaveTextContent(/09:5\d|10:00/)
    await user.click(screen.getByRole('radio', { name: /useState/ }))
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await user.click(screen.getByRole('button', { name: /Submit answers/ }))
    await user.click(await screen.findByRole('button', { name: 'Submit anyway' }))
    expect(await screen.findByRole('heading', { name: 'Results' })).toBeInTheDocument()
    await waitFor(() => expect(body).not.toBeNull())
    expect(body!.answers.map((a) => [a.question_id, a.selected])).toEqual([['q1', ['a']], ['q2', []]])
    expect(body!.answers.every((a) => Number.isInteger(a.time_ms) && a.time_ms >= 0)).toBe(true)
  })

  it('asks the engineer to apply first', async () => {
    mockApi({ 'GET /api/challenges/5': { body: { ...challenge, my_state: { ...state, applied: false, stage: 'not-applied', can_take_quiz: false } } } })
    renderRoute(<QuizPage />, { path: '/quiz/:challengeId', route: '/quiz/5' })
    expect(await screen.findByText('Apply first')).toBeInTheDocument()
  })
})

describe('QuizResultsPage (API)', () => {
  it('shows the score and hides correct answers while retakes remain', async () => {
    mockApi({
      'GET /api/challenges/5': { body: { ...challenge, my_state: { ...state, stage: 'quiz-failed', attempts: 1, best_score: 50, attempts_remaining: 2 } } },
      'GET /api/challenges/5/quiz/attempts': { body: [submittedAttempt] },
      'GET /api/quiz-attempts/9/review': {
        body: {
          attempt: submittedAttempt,
          final: false,
          questions: quiz.questions.map((q, i) => ({ ...q, selected: i === 0 ? ['a'] : [], answered_correctly: i === 0, correct_options: null, explanation: null })),
        },
      },
    })
    renderRoute(<QuizResultsPage />, { path: '/quiz/:challengeId/results', route: '/quiz/5/results' })
    expect(await screen.findByRole('heading', { name: 'Not passed this time' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Retake \(2 left\)/ })).toBeInTheDocument()
    expect(await screen.findByText(/Correct answers and explanations are shown once you pass/)).toBeInTheDocument()
    expect(screen.getByLabelText('Correct')).toBeInTheDocument()
    expect(screen.getByLabelText('Incorrect')).toBeInTheDocument()
    expect(screen.queryByText(/Explanation:/)).not.toBeInTheDocument()
  })
})
