import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoute } from '@/test/render'
import { mockApi } from '@/test/api'
import PipelinePage from './PipelinePage'
import RecruitmentStatusPage from '../engineer/RecruitmentStatusPage'

const now = new Date().toISOString()

function entry(id: number, name: string, stage: string, extra: Record<string, unknown> = {}) {
  return {
    id, engineer_id: id, engineer_name: name, company_id: 1, company_name: 'NovaGrid Systems', challenge_id: 2,
    challenge_title: 'Fix a React authentication flow', engineer_headline: '', recommended: false, stage, notes: '',
    invitations: [], offers: 0, updated_at: now, ...extra,
  }
}

describe('PipelinePage (API)', () => {
  it('shortlists a qualified candidate and offers "Record offer" only at the offer stage', async () => {
    const api = mockApi({
      'GET /api/recruiter/pipeline': { body: [entry(1, 'Mei Lin', 'qualified'), entry(2, 'Amina Diallo', 'offer')] },
      'POST /api/recruiter/pipeline/1/shortlist': { body: { ...entry(1, 'Mei Lin', 'shortlisted'), history: [], contributions: [], passed_quizzes: [] } },
    })
    const user = userEvent.setup()
    renderRoute(<PipelinePage />)
    const qualified = await screen.findByRole('region', { name: 'Qualified' })
    await user.click(await within(qualified).findByRole('button', { name: 'Shortlist' }))
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/pipeline/1/shortlist'))).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Actions for Amina Diallo' }))
    expect(await screen.findByRole('menuitem', { name: /Record offer/ })).toBeInTheDocument()
  })
})

describe('RecruitmentStatusPage (API)', () => {
  it('accepts an interview invitation through the API', async () => {
    let body: unknown = null
    mockApi({
      'GET /api/me/recruitment': {
        body: {
          entries: [
            {
              ...entry(1, 'Mei Lin', 'shortlisted'),
              invitations: [{ id: 7, scheduled_at: now, format: 'video', message: 'Let us talk.', status: 'pending', recruiter_name: 'Leila Mansour', created_at: now }],
              history: [{ from_stage: '', to_stage: 'qualified', actor_name: 'System', note: '', at: now }],
            },
          ],
        },
      },
      'POST /api/invitations/7/respond': async (request) => {
        body = await request.json()
        return { body: { id: 7, scheduled_at: now, format: 'video', message: '', status: 'accepted', recruiter_name: 'Leila Mansour', created_at: now } }
      },
    })
    const user = userEvent.setup()
    renderRoute(<RecruitmentStatusPage />)
    await user.click(await screen.findByRole('button', { name: /Accept invitation/ }))
    await waitFor(() => expect(body).toEqual({ accept: true }))
  })
})
