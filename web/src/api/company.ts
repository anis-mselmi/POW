import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type OwnChallenge = components['schemas']['OwnChallengeOut']
export type CompanyOverview = components['schemas']['CompanyOverviewOut']
export type ChallengeIn = components['schemas']['ChallengeIn']
export type ChallengeCheckIn = components['schemas']['ChallengeCheckIn']
export type Indicator = components['schemas']['IndicatorOut']

export function useCompanyOverview() {
  return useQuery({ queryKey: ['company', 'overview'], queryFn: async () => unwrap(await api.GET('/api/company/overview')) })
}

export function useOwnChallenges() {
  return useQuery({ queryKey: ['company', 'challenges'], queryFn: async () => unwrap(await api.GET('/api/company/challenges')) })
}

export function useQuizBanks() {
  return useQuery({ queryKey: ['quiz-banks'], staleTime: Infinity, queryFn: async () => unwrap(await api.GET('/api/quizzes')) })
}

function useCompanyMutation<TVars, TOut>(fn: (vars: TVars) => Promise<TOut>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['company'] })
      void client.invalidateQueries({ queryKey: ['challenges'] })
      void client.invalidateQueries({ queryKey: ['challenge'] })
    },
  })
}

export function useSaveChallenge(id: number | undefined) {
  return useCompanyMutation(async (body: ChallengeIn) =>
    id
      ? unwrap(await api.PUT('/api/company/challenges/{challenge_id}', { params: { path: { challenge_id: id } }, body }))
      : unwrap(await api.POST('/api/company/challenges', { body })),
  )
}

export type StatusAction = 'publish' | 'archive' | 'restore'

export function useChallengeStatus() {
  return useCompanyMutation(async ({ id, action }: { id: number; action: StatusAction }) => {
    const path = { params: { path: { challenge_id: id } } }
    if (action === 'publish') return unwrap(await api.POST('/api/company/challenges/{challenge_id}/publish', path))
    if (action === 'archive') return unwrap(await api.POST('/api/company/challenges/{challenge_id}/archive', path))
    return unwrap(await api.POST('/api/company/challenges/{challenge_id}/restore', path))
  })
}

/** Rule-based risk indicators for a draft, from the moderation API, at most once per pause in typing. */
export function useChallengeIndicators(input: ChallengeCheckIn | null, delayMs = 600): Indicator[] {
  const [debounced, setDebounced] = useState(input)
  const key = JSON.stringify(input)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(JSON.parse(key) as ChallengeCheckIn | null), delayMs)
    return () => window.clearTimeout(t)
  }, [key, delayMs])
  const query = useQuery({
    queryKey: ['challenge-check', debounced],
    enabled: debounced !== null,
    queryFn: async () => unwrap(await api.POST('/api/fraud/challenge-check', { body: debounced! })),
  })
  return query.data ?? []
}
