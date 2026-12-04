import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'
import type { EvidenceCheck, FigmaEvidenceResult, PrEvidenceResult, RubricScores, StatusEvent } from '@/types'

export type WorkspaceOut = components['schemas']['WorkspaceOut']
export type SubmissionOut = components['schemas']['SubmissionOut']
export type EvaluationOut = components['schemas']['EvaluationOut']
export type EvidenceCheckOut = components['schemas']['EvidenceCheckOut']
export type DraftIn = components['schemas']['DraftIn']

export function toRubricScores(scores: Record<string, number>): RubricScores {
  return {
    correctness: scores.correctness ?? 0,
    codeQuality: scores.code_quality ?? 0,
    problemSolving: scores.problem_solving ?? 0,
    testing: scores.testing ?? 0,
    documentation: scores.documentation ?? 0,
    communication: scores.communication ?? 0,
  }
}

export function toEvidenceCheck(e: EvidenceCheckOut): EvidenceCheck {
  if (e.kind === 'error') {
    const r = e.result as { message?: string }
    return { kind: 'error', url: e.url, message: r.message ?? 'The check failed', checkedAt: e.checked_at }
  }
  if (e.kind === 'github-pr') return { kind: 'github-pr', result: e.result as unknown as PrEvidenceResult }
  return { kind: 'figma-file', result: e.result as unknown as FigmaEvidenceResult }
}

export function toHistory<S extends string>(history: SubmissionOut['history']): StatusEvent<S>[] {
  return history.map((h) => ({ status: h.status as S, at: h.at, by: h.actor_name, note: h.note || undefined }))
}

const workspaceKey = (challengeId: number) => ['workspace', challengeId] as const

export function useWorkspace(challengeId: number, enabled: boolean) {
  return useQuery({
    queryKey: workspaceKey(challengeId),
    enabled,
    queryFn: async () => unwrap(await api.GET('/api/challenges/{challenge_id}/workspace', { params: { path: { challenge_id: challengeId } } })),
  })
}

function useWorkspaceMutation<TVars, TOut>(challengeId: number, fn: (vars: TVars) => Promise<TOut>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: workspaceKey(challengeId) })
      void client.invalidateQueries({ queryKey: ['challenge', challengeId] })
    },
  })
}

export function useToggleMilestone(challengeId: number) {
  return useWorkspaceMutation(challengeId, async (milestoneId: number) =>
    unwrap(await api.PUT('/api/challenges/{challenge_id}/milestones/{milestone_id}', { params: { path: { challenge_id: challengeId, milestone_id: milestoneId } } })),
  )
}

export function useSaveDraft(challengeId: number) {
  return useWorkspaceMutation(challengeId, async (draft: DraftIn) =>
    unwrap(await api.PUT('/api/challenges/{challenge_id}/submission', { params: { path: { challenge_id: challengeId } }, body: draft })),
  )
}

export function useSubmitSolution(challengeId: number) {
  return useWorkspaceMutation(challengeId, async (draft: DraftIn) =>
    unwrap(await api.POST('/api/challenges/{challenge_id}/submission/submit', { params: { path: { challenge_id: challengeId } }, body: draft })),
  )
}

export function useRerunChecks(challengeId: number) {
  return useWorkspaceMutation(challengeId, async () =>
    unwrap(await api.POST('/api/challenges/{challenge_id}/submission/checks', { params: { path: { challenge_id: challengeId } } })),
  )
}
