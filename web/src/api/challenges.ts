import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiRequestError, unwrap } from './client'
import type { components } from './schema'
import type { CardChallenge, CardCompany } from '@/components/shared/ChallengeCard'
import type { ChallengeCategory, Compensation, Difficulty } from '@/types'
import { initials } from '@/lib/format'

export type ChallengeCardOut = components['schemas']['ChallengeCardOut']
export type ApiMatch = components['schemas']['MatchOut']
export type CompensationFilter = 'any' | 'paid' | 'gte300' | 'gte500' | 'bounty'
export type ServerSort = 'newest' | 'deadline' | 'compensation' | 'applicants'

export interface MarketplaceFilters {
  q: string
  technologies: string[]
  difficulties: Difficulty[]
  categories: ChallengeCategory[]
  compensation: CompensationFilter
  hiringOnly: boolean
  savedOnly: boolean
}

export const EMPTY_MARKETPLACE_FILTERS: MarketplaceFilters = {
  q: '',
  technologies: [],
  difficulties: [],
  categories: [],
  compensation: 'any',
  hiringOnly: false,
  savedOnly: false,
}

const PALETTE = ['#2563EB', '#0D9488', '#7C3AED', '#D97706', '#DB2777', '#0F766E', '#C2410C', '#4F46E5']

export function companyView(ref: ChallengeCardOut['company']): CardCompany {
  return {
    name: ref.name,
    initials: initials(ref.name),
    color: PALETTE[ref.id % PALETTE.length],
    verification: ref.verified ? 'verified' : 'pending',
    synthetic: ref.synthetic,
  }
}

export function toCompensation(c: ChallengeCardOut['compensation']): Compensation {
  return { type: c.type as Compensation['type'], amount: Number(c.amount), currency: c.currency as Compensation['currency'] }
}

export function cardView(c: ChallengeCardOut): CardChallenge {
  return {
    id: c.id,
    title: c.title,
    summary: c.summary,
    category: c.category as ChallengeCategory,
    difficulty: c.difficulty as Difficulty,
    recruitmentOpportunity: c.recruitment_opportunity,
    technologies: c.technologies,
    estimatedHours: c.estimated_hours,
    maxEffortHours: c.max_effort_hours,
    compensation: toCompensation(c.compensation),
    deadline: c.deadline,
  }
}

export function useChallenges(filters: MarketplaceFilters, sort: ServerSort) {
  return useQuery({
    queryKey: ['challenges', filters, sort],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/challenges', {
          params: {
            query: {
              q: filters.q.trim(),
              technologies: filters.technologies.join(','),
              difficulty: filters.difficulties.join(','),
              category: filters.categories.join(','),
              compensation: filters.compensation,
              hiring_only: filters.hiringOnly,
              saved_only: filters.savedOnly,
              sort,
            },
          },
        }),
      ),
    placeholderData: (previous) => previous,
  })
}

export function useAllTechnologies() {
  const all = useChallenges(EMPTY_MARKETPLACE_FILTERS, 'newest')
  return [...new Set((all.data ?? []).flatMap((c) => c.technologies))].sort((a, b) => a.localeCompare(b))
}

export function useSavedIds(enabled: boolean) {
  return useQuery({
    queryKey: ['challenges', 'saved'],
    queryFn: async () => unwrap(await api.GET('/api/challenges/saved')).ids,
    enabled,
  })
}

export function useToggleSaved() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, saved }: { id: number; saved: boolean }) =>
      unwrap(await api.PUT('/api/challenges/{challenge_id}/saved', { params: { path: { challenge_id: id } }, body: { saved } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['challenges'] }),
  })
}

export type MatchesResult = { status: 'ok'; items: ApiMatch[] } | { status: 'needs-hours'; message: string }

/** Ranked challenges for the signed-in engineer. A missing weekly-hours value is a state to show, not an error. */
async function fetchMatches(): Promise<MatchesResult> {
  try {
    return { status: 'ok', items: unwrap(await api.GET('/api/matches')) }
  } catch (e) {
    if (e instanceof ApiRequestError && e.code === 'availability_required') return { status: 'needs-hours', message: e.message }
    throw e
  }
}

export function useMatches(enabled: boolean) {
  return useQuery({ queryKey: ['matches'], enabled, queryFn: fetchMatches })
}

export type ChallengeDetailOut = components['schemas']['ChallengeDetailOut']

export function useChallenge(id: number) {
  return useQuery({
    queryKey: ['challenge', id],
    enabled: Number.isInteger(id) && id > 0,
    queryFn: async () => unwrap(await api.GET('/api/challenges/{challenge_id}', { params: { path: { challenge_id: id } } })),
  })
}

/** The /matches session that showed this challenge, if the engineer opened the matches list in this visit. */
export function matchSessionId(client: ReturnType<typeof useQueryClient>, challengeId: number): string | null {
  const result = client.getQueryData<MatchesResult>(['matches'])
  if (result?.status !== 'ok') return null
  return result.items.find((m) => m.challenge_id === challengeId)?.session_id ?? null
}

export function useApply(challengeId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (motivation: string) =>
      unwrap(
        await api.POST('/api/challenges/{challenge_id}/apply', {
          params: { path: { challenge_id: challengeId } },
          body: { motivation, session_id: matchSessionId(client, challengeId) },
        }),
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['challenge', challengeId] })
      void client.invalidateQueries({ queryKey: ['challenges'] })
    },
  })
}

/** Matches already fetched in this visit. Never fetches: a fetch logs impressions for the whole list. */
export function useCachedMatch(challengeId: number): ApiMatch | undefined {
  const result = useQuery({ queryKey: ['matches'], enabled: false, queryFn: fetchMatches }).data
  return result?.status === 'ok' ? result.items.find((m) => m.challenge_id === challengeId) : undefined
}

/** The whole matches list fetched in this visit, or undefined. Never fetches. */
export function useCachedMatches(): MatchesResult | undefined {
  return useQuery({ queryKey: ['matches'], enabled: false, queryFn: fetchMatches }).data
}
