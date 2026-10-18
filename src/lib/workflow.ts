import type {
  Application,
  Certificate,
  Challenge,
  ChallengeSubmission,
  QualificationQuiz,
  QuizAttempt,
  RecruitmentStage,
  Role,
  SubmissionStatus,
  User,
} from '@/types'
import { getRetakeStatus, type RetakeStatus } from './quiz'

export const SUBMISSION_TRANSITIONS: Record<SubmissionStatus, SubmissionStatus[]> = {
  draft: ['submitted'],
  submitted: ['under-review'],
  'under-review': ['revision-requested', 'accepted', 'rejected'],
  'revision-requested': ['submitted'],
  accepted: [],
  rejected: [],
}

const ENGINEER_TARGETS: SubmissionStatus[] = ['submitted']
const REVIEWER_TARGETS: SubmissionStatus[] = ['under-review', 'revision-requested', 'accepted', 'rejected']

export function canTransitionSubmission(from: SubmissionStatus, to: SubmissionStatus, role: Role): boolean {
  if (!SUBMISSION_TRANSITIONS[from].includes(to)) return false
  if (role === 'engineer') return ENGINEER_TARGETS.includes(to)
  if (role === 'reviewer') return REVIEWER_TARGETS.includes(to)
  return false
}

export type ChallengeStage =
  | 'not-applied'
  | 'applied'
  | 'quiz-failed'
  | 'locked-out'
  | 'qualified'
  | 'in-progress'
  | 'submitted'
  | 'revision-requested'
  | 'accepted'
  | 'rejected'

export interface EngineerChallengeState {
  stage: ChallengeStage
  application?: Application
  attempts: QuizAttempt[]
  bestAttempt?: QuizAttempt
  passed: boolean
  submission?: ChallengeSubmission
  retake: RetakeStatus
  canApply: boolean
  canTakeQuiz: boolean
  canEnterWorkspace: boolean
  isOpen: boolean
}

export function isChallengeOpen(challenge: Challenge, now = new Date()): boolean {
  return challenge.status === 'published' && new Date(challenge.deadline).getTime() > now.getTime()
}

export function getEngineerChallengeState(
  challenge: Challenge,
  quiz: QualificationQuiz,
  engineerId: string,
  data: { applications: Application[]; attempts: QuizAttempt[]; submissions: ChallengeSubmission[] },
  now = new Date(),
): EngineerChallengeState {
  const application = data.applications.find((a) => a.challengeId === challenge.id && a.engineerId === engineerId)
  const attempts = data.attempts
    .filter((a) => a.challengeId === challenge.id && a.engineerId === engineerId)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
  const bestAttempt = attempts.reduce<QuizAttempt | undefined>((best, a) => (!best || a.score > best.score ? a : best), undefined)
  const passed = attempts.some((a) => a.passed)
  const submission = data.submissions.find((s) => s.challengeId === challenge.id && s.engineerId === engineerId)
  const retake = getRetakeStatus(quiz, attempts)
  const isOpen = isChallengeOpen(challenge, now)

  let stage: ChallengeStage = 'not-applied'
  if (application) stage = 'applied'
  if (application && attempts.length > 0 && !passed) stage = retake.allowed ? 'quiz-failed' : 'locked-out'
  if (application && passed) stage = 'qualified'
  if (submission) {
    const map: Record<SubmissionStatus, ChallengeStage> = {
      draft: 'in-progress',
      submitted: 'submitted',
      'under-review': 'submitted',
      'revision-requested': 'revision-requested',
      accepted: 'accepted',
      rejected: 'rejected',
    }
    if (passed) stage = map[submission.status]
  }

  return {
    stage,
    application,
    attempts,
    bestAttempt,
    passed,
    submission,
    retake,
    canApply: !application && isOpen,
    canTakeQuiz: !!application && retake.allowed && isOpen,
    canEnterWorkspace: !!application && passed,
    isOpen,
  }
}

export interface CertificateCheck {
  ok: boolean
  reason?: string
}

export function canIssueCertificate(
  submission: ChallengeSubmission | undefined,
  challenge: Challenge | undefined,
  approver: User | undefined,
  existing: Certificate[],
): CertificateCheck {
  if (!submission || !challenge) return { ok: false, reason: 'Submission not found.' }
  if (!approver || approver.role !== 'reviewer') return { ok: false, reason: 'Only a company reviewer can approve certificates.' }
  if (approver.companyId !== challenge.companyId) return { ok: false, reason: 'Reviewer must belong to the issuing company.' }
  if (submission.status !== 'accepted') return { ok: false, reason: 'The contribution must be accepted before a certificate can be issued.' }
  if (existing.some((c) => c.submissionId === submission.id)) return { ok: false, reason: 'A certificate was already issued for this contribution.' }
  return { ok: true }
}

export function nextCertificateId(existing: Certificate[], year = 2026): string {
  const max = existing.reduce((m, c) => {
    const n = Number(c.id.split('-')[2])
    return Number.isFinite(n) && n > m ? n : m
  }, 400)
  return `POW-${year}-${String(max + 1).padStart(4, '0')}`
}

export const RECRUITMENT_STAGES: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired', 'rejected']

const PROGRESS_ORDER: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired']

export function stageRank(stage: RecruitmentStage): number {
  return PROGRESS_ORDER.indexOf(stage)
}

/** Automatic system events may only move a candidate forward, and never into offer/hired. */
export function autoAdvance(current: RecruitmentStage | undefined, target: 'qualified' | 'challenge-completed'): RecruitmentStage {
  if (!current) return target
  if (current === 'rejected') return current
  return stageRank(target) > stageRank(current) ? target : current
}

export function canMoveStage(from: RecruitmentStage, to: RecruitmentStage): CertificateCheck {
  if (from === to) return { ok: false, reason: 'Candidate is already in this stage.' }
  if (to === 'hired' && from !== 'offer') return { ok: false, reason: 'A candidate can only be marked hired after an offer.' }
  if (to === 'offer' && stageRank(from) < stageRank('interview')) return { ok: false, reason: 'An offer requires a completed interview stage.' }
  if (from === 'hired') return { ok: false, reason: 'Hired candidates cannot be moved.' }
  return { ok: true }
}
