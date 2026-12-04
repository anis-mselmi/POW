import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'
import type { ReviewDecision, RubricKey, RubricScores } from '@/types'

export type ReviewQueueItem = components['schemas']['ReviewQueueItem']
export type ReviewDetail = components['schemas']['ReviewDetailOut']
export type DraftOut = components['schemas']['DraftOut']

const API_KEY: Record<RubricKey, string> = {
  correctness: 'correctness',
  codeQuality: 'code_quality',
  problemSolving: 'problem_solving',
  testing: 'testing',
  documentation: 'documentation',
  communication: 'communication',
}

export function toApiScores(scores: RubricScores): components['schemas']['ScoresIn'] {
  return Object.fromEntries(Object.entries(scores).map(([k, v]) => [API_KEY[k as RubricKey], v])) as components['schemas']['ScoresIn']
}

/** The draft is on the contract's 0–100 scale; reviewers score in whole steps from 1 to 5 (step × 20). */
export function draftToSteps(draft: Record<string, number>): RubricScores {
  const step = (v: number | undefined) => Math.min(5, Math.max(1, Math.round((v ?? 0) / 20)))
  return {
    correctness: step(draft.correctness),
    codeQuality: step(draft.code_quality),
    problemSolving: step(draft.problem_solving),
    testing: step(draft.testing),
    documentation: step(draft.documentation),
    communication: step(draft.communication),
  }
}

export function useReviewQueue() {
  return useQuery({ queryKey: ['review-queue'], queryFn: async () => unwrap(await api.GET('/api/reviewer/submissions')) })
}

const detailKey = (id: number) => ['review', id] as const

export function useReviewDetail(id: number) {
  return useQuery({
    queryKey: detailKey(id),
    enabled: Number.isInteger(id) && id > 0,
    queryFn: async () => unwrap(await api.GET('/api/reviewer/submissions/{submission_id}', { params: { path: { submission_id: id } } })),
  })
}

export function useDraft(id: number, enabled: boolean) {
  return useQuery({
    queryKey: ['draft', id],
    enabled,
    staleTime: Infinity,
    queryFn: async () => unwrap(await api.GET('/api/submissions/{submission_id}/draft', { params: { path: { submission_id: id } } })),
  })
}

function useReviewMutation<TVars, TOut>(id: number, fn: (vars: TVars) => Promise<TOut>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: detailKey(id) })
      void client.invalidateQueries({ queryKey: ['review-queue'] })
    },
  })
}

export function useStartReview(id: number) {
  return useReviewMutation(id, async () => unwrap(await api.POST('/api/reviewer/submissions/{submission_id}/start-review', { params: { path: { submission_id: id } } })))
}

export function useEvaluate(id: number) {
  return useReviewMutation(id, async (input: { scores: RubricScores; feedback: string; decision: ReviewDecision; recommendInterview: boolean }) =>
    unwrap(
      await api.POST('/api/reviewer/submissions/{submission_id}/evaluation', {
        params: { path: { submission_id: id } },
        body: { scores: toApiScores(input.scores), feedback: input.feedback, decision: input.decision, recommend_interview: input.recommendInterview },
      }),
    ),
  )
}

export function useIssueCertificate(id: number) {
  return useReviewMutation(id, async () => unwrap(await api.POST('/api/reviewer/submissions/{submission_id}/certificate', { params: { path: { submission_id: id } } })))
}
