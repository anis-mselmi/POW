import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useAppStore } from '@/store/app-store'
import { buildSeed } from '@/data/seed'
import { TooltipProvider } from '@/components/ui/tooltip'
import { VerificationBadge } from '@/components/shared/Avatars'
import { EvidencePanel } from '@/components/shared/EvidencePanel'
import { MatchDetails } from '@/components/shared/MatchScore'
import { APP_MODE } from './api'
import { demonstratedSkills, fetchMatches, rulesMatch } from './matching'
import type { PrEvidenceResult } from '@/types'

const seed = buildSeed()
const yasmine = seed.engineers.find((e) => e.id === 'e-yasmine')!

const pr = (over: Partial<PrEvidenceResult>): PrEvidenceResult => ({
  id: 'x',
  url: 'https://github.com/acme/api/pull/7',
  repository: 'acme/api',
  number: 7,
  accessible: true,
  accessNote: 'Public repository.',
  tokenUsed: 'your-github-oauth-token',
  author: { login: 'someone', id: '7' },
  connectedAccount: { login: 'octo' },
  authorship: 'author-mismatch',
  repoMatchesChallenge: true,
  expectedRepository: 'acme/api',
  state: 'closed',
  merged: true,
  mergedAt: '2026-01-02T00:00:00Z',
  reviews: { approved: 1, changesRequested: 0, commented: 0 },
  commits: { total: 2, byConnectedAccount: 0 },
  title: 'Fix N+1',
  checkedAt: '2026-10-18T10:00:00Z',
  statements: ['A matching GitHub username alone is not proof of authorship.'],
  ...over,
})

describe('matching service (demo mode)', () => {
  it('runs in demo mode in tests and labels every score as rule-based', async () => {
    expect(APP_MODE).toBe('demo')
    const set = await fetchMatches(yasmine, seed.challenges, [])
    expect(set.source).toBe('rules')
    expect(set.fallbackReason).toBe('Demo mode')
    expect([...set.matches.values()].every((m) => m.source === 'rules')).toBe(true)
  })

  it('marks closed challenges ineligible in the fallback too', () => {
    const closed = { ...seed.challenges[0], deadline: '2020-01-01T00:00:00.000Z' }
    expect(rulesMatch(yasmine, closed).eligible).toBe(false)
  })

  it('derives demonstrated skills only from accepted contributions', () => {
    expect(demonstratedSkills('e-yasmine', seed.submissions, seed.challenges).sort()).toEqual(['Accessibility', 'React', 'TypeScript'])
    expect(demonstratedSkills('e-omar', seed.submissions, seed.challenges)).toEqual([])
  })

  it('shows the fallback label in match details', () => {
    render(
      <TooltipProvider>
        <MatchDetails match={rulesMatch(yasmine, seed.challenges[1])} fallbackReason="AI provider error" />
      </TooltipProvider>,
    )
    expect(screen.getByText(/Rule-based fallback · AI provider error/)).toBeInTheDocument()
  })
})

describe('trust UI', () => {
  it('never shows a genuine verified badge for demo companies', () => {
    render(
      <TooltipProvider>
        <VerificationBadge status="verified" showLabel />
      </TooltipProvider>,
    )
    expect(screen.getByText('Demo verified')).toBeInTheDocument()
    expect(screen.queryByText(/^Verified$/)).not.toBeInTheDocument()
  })

  it('renders evidence checks honestly, including author mismatches', () => {
    render(<EvidencePanel checks={[{ kind: 'github-pr', result: pr({}) }]} />)
    expect(screen.getByText(/Opened by a different GitHub account/)).toBeInTheDocument()
    expect(screen.getByText(/not proof of authorship/)).toBeInTheDocument()
    expect(screen.getByText('@someone')).toBeInTheDocument()
  })

  it('says plainly when no evidence was checked', () => {
    render(<EvidencePanel checks={undefined} />)
    expect(screen.getByText(/Demo mode: evidence links are not checked/)).toBeInTheDocument()
  })
})

describe('store: evidence attachment', () => {
  beforeEach(() => {
    useAppStore.getState().resetDemo()
    useAppStore.getState().logout()
  })

  it('attaches server checks only to the signed-in engineer’s own submission', () => {
    const s = useAppStore.getState
    s().login('u-eng-mei')
    expect(s().attachEvidenceChecks('ch-react-auth', [{ kind: 'github-pr', result: pr({ authorship: 'opened-by-connected-account' }) }]).ok).toBe(true)
    expect(s().submissions.find((x) => x.id === 's-8')?.evidenceChecks).toHaveLength(1)
    s().login('u-eng-yasmine')
    expect(s().attachEvidenceChecks('ch-react-auth', []).ok).toBe(false)
    s().login('u-reviewer-rafael')
    expect(s().attachEvidenceChecks('ch-react-auth', []).ok).toBe(false)
  })
})
