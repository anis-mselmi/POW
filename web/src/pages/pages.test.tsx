import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useAppStore } from '@/store/app-store'
import { quizById } from '@/data/quizzes'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import { RequireRole } from '@/components/layout/Guards'
import MarketplacePage from './challenges/MarketplacePage'
import ChallengeFormPage from './company/ChallengeFormPage'
import QuizPage from './quiz/QuizPage'
import QuizResultsPage from './quiz/QuizResultsPage'
import LoginPage from './auth/LoginPage'
import VerifyPage from './certificates/VerifyPage'

const s = () => useAppStore.getState()

beforeEach(() => {
  s().resetDemo()
  s().logout()
})

describe('MarketplacePage', () => {
  it('filters challenges by search and difficulty', async () => {
    s().login('u-eng-yasmine')
    const user = userEvent.setup()
    renderRoute(<MarketplacePage />)
    expect(screen.getByText('12 challenges', { exact: false })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search challenges'), 'docker')
    expect(screen.getByText('1 challenge', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Debug a Docker deployment' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Expert' }))
    expect(screen.getByText('No challenges match these filters')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(screen.getByText('12 challenges', { exact: false })).toBeInTheDocument()
  })

  it('saves challenges and filters to saved ones', async () => {
    s().login('u-eng-yasmine')
    const user = userEvent.setup()
    renderRoute(<MarketplacePage />)
    await user.click(screen.getByRole('switch', { name: /Saved/ }))
    expect(screen.getByText('2 challenges', { exact: false })).toBeInTheDocument()
    const saveButtons = screen.getAllByRole('button', { name: 'Remove from saved' })
    await user.click(saveButtons[0])
    expect(screen.getByText('1 challenge', { exact: false })).toBeInTheDocument()
    expect(s().saved['u-eng-yasmine']).toHaveLength(1)
  })
})

describe('Role guards', () => {
  it('blocks the wrong role and offers a one-click switch', async () => {
    s().login('u-eng-yasmine')
    const api = mockApi({
      'POST /api/auth/demo-login': { body: { user: { id: 7, email: 'rafael@novagrid.example', name: 'Rafael Costa', roles: ['reviewer'] } } },
    })
    const user = userEvent.setup()
    renderRoute(<RequireRole roles={['reviewer']}><h1>Reviewer area</h1></RequireRole>)
    expect(screen.getByText(/This view is for Company Reviewer accounts/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue as Rafael Costa/ }))
    expect(await screen.findByRole('heading', { name: 'Reviewer area' })).toBeInTheDocument()
    expect(s().currentUserId).toBe('u-reviewer-rafael')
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

describe('ChallengeFormPage', () => {
  it('shows validation errors, then publishes a sample challenge', async () => {
    s().login('u-company-nadia')
    const user = userEvent.setup()
    renderRoute(<ChallengeFormPage />, { path: '/company/challenges/new', route: '/company/challenges/new', extra: [{ path: '/company/challenges', element: <h1>Manage</h1> }] })
    await user.click(screen.getByRole('button', { name: /Publish challenge/ }))
    expect(await screen.findByText('Title should be at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('Select a qualification quiz')).toBeInTheDocument()
    const before = s().challenges.length
    await user.click(screen.getByRole('button', { name: /Fill with sample/ }))
    await user.click(screen.getByRole('button', { name: /Publish challenge/ }))
    expect(await screen.findByRole('heading', { name: 'Manage' })).toBeInTheDocument()
    expect(s().challenges).toHaveLength(before + 1)
    expect(s().challenges[0]).toMatchObject({ title: 'Build a real-time grid alerts panel', status: 'published', companyId: 'c-novagrid' })
  })
})

describe('QuizPage', () => {
  it('runs a timed quiz, grades it and unlocks eligibility', async () => {
    s().login('u-eng-yasmine')
    const user = userEvent.setup()
    const quiz = quizById('quiz-git')!
    renderRoute(<QuizPage />, { path: '/quiz/:challengeId', route: '/quiz/ch-oss-i18n', extra: [{ path: '/quiz/:challengeId/results', element: <QuizResultsPage /> }] })
    await user.click(screen.getByRole('button', { name: /Start quiz/ }))
    expect(screen.getByRole('timer')).toHaveTextContent('08:00')
    for (const [i, q] of quiz.questions.entries()) {
      await screen.findByText(q.prompt)
      const group = await screen.findByRole(q.type === 'multiple' ? 'group' : 'radiogroup', { name: 'Answer options' })
      for (const id of q.correct) {
        const text = q.options.find((o) => o.id === id)!.text
        await user.click(within(group).getByText(text))
      }
      if (i < quiz.questions.length - 1) await user.click(screen.getByRole('button', { name: /Next/ }))
    }
    await user.click(screen.getByRole('button', { name: /Submit answers/ }))
    expect(await screen.findByRole('heading', { name: 'Qualification passed' })).toBeInTheDocument()
    await waitFor(() => expect(s().applications.find((a) => a.id === 'a-3')?.status).toBe('qualified'))
    expect(screen.getAllByText(/Explanation:/)).toHaveLength(quiz.questions.length)
  })
})

describe('VerifyPage', () => {
  it('shows a found record with a demo disclaimer and handles unknown IDs', () => {
    renderRoute(<VerifyPage />, { path: '/verify/:certificateId', route: '/verify/POW-2026-0398' })
    expect(screen.getByText(/Record found/)).toBeInTheDocument()
    expect(screen.getByText('Lucas Moreau')).toBeInTheDocument()
    expect(screen.getByText(/does not provide cryptographic verification/)).toBeInTheDocument()
  })
  it('reports missing certificates', () => {
    renderRoute(<VerifyPage />, { path: '/verify/:certificateId', route: '/verify/POW-0000' })
    expect(screen.getByText(/No certificate found/)).toBeInTheDocument()
  })
})
