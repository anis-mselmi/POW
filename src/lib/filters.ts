import type { Challenge, ChallengeCategory, Company, Difficulty } from '@/types'

export type CompensationFilter = 'any' | 'paid' | 'gte300' | 'gte500' | 'bounty'
export type SortKey = 'match' | 'newest' | 'deadline' | 'compensation' | 'applicants'

export interface ChallengeFilters {
  query: string
  technologies: string[]
  difficulties: Difficulty[]
  categories: ChallengeCategory[]
  compensation: CompensationFilter
  hiringOnly: boolean
  savedOnly: boolean
}

export const EMPTY_FILTERS: ChallengeFilters = {
  query: '',
  technologies: [],
  difficulties: [],
  categories: [],
  compensation: 'any',
  hiringOnly: false,
  savedOnly: false,
}

export interface FilterContext {
  companies: Map<string, Company>
  saved: string[]
}

function matchesCompensation(c: Challenge, f: CompensationFilter) {
  const amt = c.compensation.type === 'unpaid' ? 0 : c.compensation.amount
  switch (f) {
    case 'any':
      return true
    case 'paid':
      return c.compensation.type === 'paid'
    case 'gte300':
      return amt >= 300
    case 'gte500':
      return amt >= 500
    case 'bounty':
      return c.compensation.type === 'bounty'
  }
}

export function filterChallenges(list: Challenge[], f: ChallengeFilters, ctx: FilterContext): Challenge[] {
  const q = f.query.trim().toLowerCase()
  return list.filter((c) => {
    if (c.status !== 'published') return false
    if (q) {
      const company = ctx.companies.get(c.companyId)?.name ?? ''
      const hay = [c.title, c.summary, company, c.field, ...c.technologies].join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    if (f.technologies.length && !f.technologies.every((t) => c.technologies.includes(t))) return false
    if (f.difficulties.length && !f.difficulties.includes(c.difficulty)) return false
    if (f.categories.length && !f.categories.includes(c.category)) return false
    if (!matchesCompensation(c, f.compensation)) return false
    if (f.hiringOnly && !c.recruitmentOpportunity) return false
    if (f.savedOnly && !ctx.saved.includes(c.id)) return false
    return true
  })
}

export function sortChallenges(list: Challenge[], key: SortKey, helpers: { match?: (c: Challenge) => number; applicants: (c: Challenge) => number }): Challenge[] {
  const arr = [...list]
  switch (key) {
    case 'match':
      return helpers.match ? arr.sort((a, b) => helpers.match!(b) - helpers.match!(a)) : arr
    case 'newest':
      return arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    case 'deadline':
      return arr.sort((a, b) => a.deadline.localeCompare(b.deadline))
    case 'compensation':
      return arr.sort((a, b) => b.compensation.amount - a.compensation.amount)
    case 'applicants':
      return arr.sort((a, b) => helpers.applicants(b) - helpers.applicants(a))
  }
}

export function allTechnologies(list: Challenge[]): string[] {
  return [...new Set(list.filter((c) => c.status === 'published').flatMap((c) => c.technologies))].sort((a, b) => a.localeCompare(b))
}
