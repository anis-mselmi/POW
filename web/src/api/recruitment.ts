import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'
import type { RecruitmentStage, StatusEvent } from '@/types'

export type PipelineEntry = components['schemas']['EntryOut']
export type EntryDetail = components['schemas']['EntryDetailOut']
export type MyEntry = components['schemas']['MyEntryOut']
export type InvitationOut = components['schemas']['InvitationOut']
export type Talent = components['schemas']['TalentOut']
export type CandidateOut = components['schemas']['CandidateOut']

type HistoryRow = { from_stage: string; to_stage: string; actor_name: string; note: string; at: string }

export function toStageHistory(history: Record<string, unknown>[]): StatusEvent<RecruitmentStage>[] {
  return (history as HistoryRow[]).map((h) => ({ status: h.to_stage as RecruitmentStage, at: h.at, by: h.actor_name, note: h.note || undefined }))
}

export function usePipeline() {
  return useQuery({ queryKey: ['pipeline'], queryFn: async () => unwrap(await api.GET('/api/recruiter/pipeline')) })
}

export function useEntryDetail(id: number | undefined) {
  return useQuery({
    queryKey: ['pipeline', 'entry', id],
    enabled: id !== undefined,
    queryFn: async () => unwrap(await api.GET('/api/recruiter/pipeline/{entry_id}', { params: { path: { entry_id: id! } } })),
  })
}

export function useTalent() {
  return useQuery({ queryKey: ['pipeline', 'talent'], queryFn: async () => unwrap(await api.GET('/api/recruiter/talent')) })
}

export function useCandidates(challengeId: number | undefined) {
  return useQuery({
    queryKey: ['candidates', challengeId],
    enabled: challengeId !== undefined,
    queryFn: async () => unwrap(await api.GET('/api/challenges/{challenge_id}/candidates', { params: { path: { challenge_id: challengeId! } } })),
  })
}

export function useMyRecruitment() {
  return useQuery({ queryKey: ['my-recruitment'], queryFn: async () => unwrap(await api.GET('/api/me/recruitment')) })
}

function usePipelineMutation<TVars, TOut>(fn: (vars: TVars) => Promise<TOut>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => void client.invalidateQueries({ queryKey: ['pipeline'] }) })
}

export function useMoveStage() {
  return usePipelineMutation(async ({ id, stage }: { id: number; stage: RecruitmentStage }) =>
    stage === 'shortlisted'
      ? unwrap(await api.POST('/api/recruiter/pipeline/{entry_id}/shortlist', { params: { path: { entry_id: id } } }))
      : unwrap(await api.POST('/api/recruiter/pipeline/{entry_id}/stage', { params: { path: { entry_id: id } }, body: { stage, note: '' } })),
  )
}

export function useInvite() {
  return usePipelineMutation(async ({ id, scheduledAt, format, message }: { id: number; scheduledAt: string; format: string; message: string }) =>
    unwrap(await api.POST('/api/recruiter/pipeline/{entry_id}/invitations', { params: { path: { entry_id: id } }, body: { scheduled_at: scheduledAt, format, message } })),
  )
}

export function useRecordOffer() {
  return usePipelineMutation(async ({ id, note }: { id: number; note: string }) =>
    unwrap(await api.POST('/api/recruiter/pipeline/{entry_id}/offer', { params: { path: { entry_id: id } }, body: { note } })),
  )
}

export function useAddFromTalent() {
  return usePipelineMutation(async (engineerId: number) =>
    unwrap(await api.POST('/api/recruiter/pipeline', { body: { engineer_id: engineerId, stage: 'shortlisted' } })),
  )
}

export function useRespondInvitation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, accept }: { id: number; accept: boolean }) =>
      unwrap(await api.POST('/api/invitations/{invitation_id}/respond', { params: { path: { invitation_id: id } }, body: { accept } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['my-recruitment'] }),
  })
}

export function useRecruitingCompanies() {
  return useQuery({ queryKey: ['pipeline', 'companies'], queryFn: async () => unwrap(await api.GET('/api/recruiter/companies')) })
}
