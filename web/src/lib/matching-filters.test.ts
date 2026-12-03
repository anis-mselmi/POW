import { describe, expect, it } from 'vitest'
import { buildSeed } from '@/data/seed'
import { computeMatch, rankChallenges } from './matching'
import { EMPTY_FILTERS, filterChallenges, sortChallenges } from './filters'
import { isGithubPrUrl, isProviderUrl, isRepoUrl, submissionSchema } from './validation'

const seed = buildSeed()
const yasmine = seed.engineers.find((e) => e.id === 'e-yasmine')!
const amina = seed.engineers.find((e) => e.id === 'e-amina')!
const ch = (id: string) => seed.challenges.find((c) => c.id === id)!
const ctx = { companies: new Map(seed.companies.map((c) => [c.id, c])), saved: ['ch-pg-query'] }

describe('prototype matching algorithm', () => {
  it('is deterministic and bounded', () => {
    const a = computeMatch(yasmine, ch('ch-react-auth'))
    const b = computeMatch(yasmine, ch('ch-react-auth'))
    expect(a).toEqual(b)
    expect(a.score).toBeGreaterThanOrEqual(0)
    expect(a.score).toBeLessThanOrEqual(100)
  })
  it('explains matched and missing skills', () => {
    const m = computeMatch(yasmine, ch('ch-react-auth'))
    expect(m.matched).toEqual(expect.arrayContaining(['React', 'TypeScript']))
    expect(m.explanation).toMatch(/match/)
    expect(m.breakdown.reduce((s, b) => s + b.weight, 0)).toBeCloseTo(1)
  })
  it('ranks relevant challenges higher for each profile', () => {
    expect(computeMatch(yasmine, ch('ch-react-auth')).score).toBeGreaterThan(computeMatch(yasmine, ch('ch-ml-inference')).score)
    expect(rankChallenges(amina, seed.challenges)[0].challenge.id).toBe('ch-ml-inference')
  })
  it('suggests unit testing when criteria mention tests and the profile lacks it', () => {
    expect(computeMatch(yasmine, ch('ch-react-auth')).suggestions).toContain('Unit testing')
  })
})

describe('marketplace filtering', () => {
  it('returns all 12 published challenges with no filters', () => {
    expect(filterChallenges(seed.challenges, EMPTY_FILTERS, ctx)).toHaveLength(12)
  })
  it('searches title, company and technology', () => {
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, query: 'docker' }, ctx).map((c) => c.id)).toEqual(['ch-docker-debug'])
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, query: 'Quantia' }, ctx)).toHaveLength(2)
  })
  it('filters by technology (all selected), difficulty, category and compensation', () => {
    const tech = filterChallenges(seed.challenges, { ...EMPTY_FILTERS, technologies: ['React', 'TypeScript'] }, ctx)
    expect(tech.every((c) => c.technologies.includes('React') && c.technologies.includes('TypeScript'))).toBe(true)
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, difficulties: ['expert'] }, ctx).map((c) => c.id)).toEqual(['ch-ml-inference'])
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, categories: ['open-source'] }, ctx)).toHaveLength(2)
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, compensation: 'gte500' }, ctx).every((c) => c.compensation.amount >= 500)).toBe(true)
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, compensation: 'bounty' }, ctx).every((c) => c.compensation.type === 'bounty')).toBe(true)
  })
  it('filters saved and hiring-only challenges', () => {
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, savedOnly: true }, ctx).map((c) => c.id)).toEqual(['ch-pg-query'])
    expect(filterChallenges(seed.challenges, { ...EMPTY_FILTERS, hiringOnly: true }, ctx).every((c) => c.recruitmentOpportunity)).toBe(true)
  })
  it('excludes drafts and archived challenges', () => {
    const list = seed.challenges.map((c, i) => (i === 0 ? { ...c, status: 'draft' as const } : c))
    expect(filterChallenges(list, EMPTY_FILTERS, ctx)).toHaveLength(11)
  })
  it('sorts by compensation and deadline', () => {
    const byPay = sortChallenges(seed.challenges, 'compensation', { applicants: () => 0 })
    expect(byPay[0].id).toBe('ch-ml-inference')
    const byDeadline = sortChallenges(seed.challenges, 'deadline', { applicants: () => 0 })
    expect(byDeadline[0].id).toBe('ch-docker-debug')
  })
})

describe('URL validation', () => {
  it('validates GitHub pull request URLs', () => {
    expect(isGithubPrUrl('https://github.com/org/repo/pull/12')).toBe(true)
    expect(isGithubPrUrl('https://github.com/org/repo')).toBe(false)
    expect(isGithubPrUrl('https://gitlab.com/org/repo/pull/12')).toBe(false)
    expect(isGithubPrUrl('not a url')).toBe(false)
  })
  it('validates repository and provider profile URLs', () => {
    expect(isRepoUrl('https://gitlab.com/a/b')).toBe(true)
    expect(isProviderUrl('linkedin', 'https://www.linkedin.com/in/jane-doe')).toBe(true)
    expect(isProviderUrl('linkedin', 'https://linkedin.com/company/x')).toBe(false)
    expect(isProviderUrl('github', 'https://github.com/jane')).toBe(true)
  })
  it('requires at least one evidence link and a real explanation', () => {
    const base = { prUrl: '', repoUrl: '', figmaUrl: '', explanation: 'x'.repeat(50), supportingLinks: '' }
    expect(submissionSchema.safeParse(base).success).toBe(false)
    expect(submissionSchema.safeParse({ ...base, prUrl: 'https://github.com/o/r/pull/1' }).success).toBe(true)
    expect(submissionSchema.safeParse({ ...base, prUrl: 'https://github.com/o/r/pull/1', explanation: 'short' }).success).toBe(false)
    expect(submissionSchema.safeParse({ ...base, prUrl: 'https://github.com/o/r/pull/1', supportingLinks: 'nope' }).success).toBe(false)
  })
})
