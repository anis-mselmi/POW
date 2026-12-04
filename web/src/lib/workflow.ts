import type { RecruitmentStage } from '@/types'

/** Pipeline stages in board order. The server enforces the same transition rules; this only disables menu options. */
export const RECRUITMENT_STAGES: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired', 'rejected']

const PROGRESS_ORDER: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired']

export function stageRank(stage: RecruitmentStage): number {
  return PROGRESS_ORDER.indexOf(stage)
}

export interface StageCheck {
  ok: boolean
  reason?: string
}

export function canMoveStage(from: RecruitmentStage, to: RecruitmentStage): StageCheck {
  if (from === to) return { ok: false, reason: 'Candidate is already in this stage.' }
  if (to === 'hired' && from !== 'offer') return { ok: false, reason: 'A candidate can only be marked hired after an offer.' }
  if (to === 'offer' && stageRank(from) < stageRank('interview')) return { ok: false, reason: 'An offer requires a completed interview stage.' }
  if (from === 'hired') return { ok: false, reason: 'Hired candidates cannot be moved.' }
  return { ok: true }
}
