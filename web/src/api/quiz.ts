import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type QuizOut = components['schemas']['QuizOut']
export type QuizQuestion = components['schemas']['QuestionOut']
export type AttemptSummary = components['schemas']['AttemptSummaryOut']
export type AttemptReview = components['schemas']['ReviewOut']
export type AnswerIn = components['schemas']['AnswerIn']

export function useQuiz(challengeId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['quiz', challengeId],
    enabled,
    staleTime: Infinity,
    queryFn: async () => unwrap(await api.GET('/api/challenges/{challenge_id}/quiz', { params: { path: { challenge_id: challengeId } } })),
  })
}

export function useMyAttempts(challengeId: number, enabled = true) {
  return useQuery({
    queryKey: ['quiz-attempts', challengeId],
    enabled,
    queryFn: async () => unwrap(await api.GET('/api/challenges/{challenge_id}/quiz/attempts', { params: { path: { challenge_id: challengeId } } })),
  })
}

export function useAttemptReview(attemptId: number | undefined) {
  return useQuery({
    queryKey: ['quiz-review', attemptId],
    enabled: attemptId !== undefined,
    queryFn: async () => unwrap(await api.GET('/api/quiz-attempts/{attempt_id}/review', { params: { path: { attempt_id: attemptId! } } })),
  })
}

/** Starts an attempt, or resumes the open one; the server sets the deadline. */
export function useStartAttempt(challengeId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/challenges/{challenge_id}/quiz/attempts', { params: { path: { challenge_id: challengeId } } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['quiz-attempts', challengeId] }),
  })
}

export function useSubmitAttempt(challengeId: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ attemptId, answers }: { attemptId: number; answers: AnswerIn[] }) =>
      unwrap(await api.POST('/api/quiz-attempts/{attempt_id}/submit', { params: { path: { attempt_id: attemptId } }, body: { answers } })),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['quiz-attempts', challengeId] })
      void client.invalidateQueries({ queryKey: ['challenge', challengeId] })
    },
  })
}
