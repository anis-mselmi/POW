import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import ProfilePage from './ProfilePage'

const profile = { user_id: 1, headline: 'Backend engineer', specialization: 'Backend', availability: 'open-to-work', availability_hours_per_week: null, preferred_difficulty: 'advanced', interests: ['Backend'] }

describe('ProfilePage (API)', () => {
  it('saves weekly hours and interests, and shows skills measured by quiz', async () => {
    let body: Record<string, unknown> | null = null
    mockApi({
      'GET /api/auth/me': { body: { user: { id: 1, email: 'lucas@demo.pow.example', name: 'Lucas Moreau', roles: ['engineer'] } } },
      'GET /api/engineer/profile': { body: profile },
      'GET /api/me/skills': { body: { measured: [{ skill: 'Spring Boot', level: 0.72, label: 'measured by quiz', source: 'rules', model_version: 'rules-1', updated_at: new Date().toISOString() }], self_declared: [] } },
      'PUT /api/engineer/profile': async (request) => {
        body = await request.json()
        return { body: { ...profile, ...(body as object) } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<ProfilePage />)
    expect(await screen.findByText('Spring Boot')).toBeInTheDocument()
    expect(screen.getByText(/measured by quiz/)).toBeInTheDocument()
    await user.type(await screen.findByLabelText('Hours per week for challenges'), '12')
    await user.click(screen.getByRole('button', { name: 'DevOps & Cloud' }))
    await user.click(screen.getByRole('button', { name: /Save profile/ }))
    await waitFor(() => expect(body).not.toBeNull())
    expect(body).toMatchObject({ availability_hours_per_week: 12, interests: ['Backend', 'DevOps & Cloud'], preferred_difficulty: 'advanced' })
  })
})
