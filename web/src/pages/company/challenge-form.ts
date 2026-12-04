import { z } from 'zod'
import type { Challenge, ChallengeCategory, Difficulty, EngineeringField } from '@/types'
import type { ChallengeInput } from '@/store/app-store'
import { isFigmaUrl, isRepoUrl } from '@/lib/validation'
import type { ChallengeDetailOut } from '@/api/challenges'
import type { ChallengeCheckIn, ChallengeIn } from '@/api/company'

export const FIELDS: EngineeringField[] = ['Backend', 'Frontend', 'Full-stack', 'Data & ML', 'DevOps & Cloud', 'Product Design', 'QA & Testing', 'Mobile']
export const CATEGORIES: ChallengeCategory[] = ['hiring', 'paid', 'open-source']
export const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'expert']

const lines = (min: number, label: string) =>
  z.string().refine((v) => v.split('\n').map((s) => s.trim()).filter(Boolean).length >= min, `Add at least ${min} ${label} (one per line)`)

export const challengeSchema = z
  .object({
    title: z.string().trim().min(8, 'Title should be at least 8 characters').max(90),
    summary: z.string().trim().min(20, 'Summary should be at least 20 characters').max(200),
    description: z.string().trim().min(60, 'Describe the problem in at least 60 characters'),
    field: z.enum(FIELDS as [EngineeringField, ...EngineeringField[]]),
    category: z.enum(CATEGORIES as [ChallengeCategory, ...ChallengeCategory[]]),
    difficulty: z.enum(DIFFICULTIES as [Difficulty, ...Difficulty[]]),
    technologies: z.string().refine((v) => v.split(',').map((s) => s.trim()).filter(Boolean).length >= 1, 'Add at least one technology'),
    estimatedHours: z.number({ error: "Enter a number" }).int().min(1, 'At least 1 hour').max(40, 'Keep challenges under 40 hours'),
    maxEffortHours: z.number({ error: "Enter a number" }).int().min(1).max(40, 'Effort cap cannot exceed 40 hours'),
    compensationType: z.enum(['paid', 'bounty', 'unpaid']),
    compensationAmount: z.number({ error: "Enter a number" }).min(0),
    currency: z.enum(['EUR', 'USD', 'TND']),
    deadline: z.string().refine((v) => !!v && new Date(v).getTime() > Date.now(), 'Deadline must be in the future'),
    quizId: z.string().min(1, 'Select a qualification quiz'),
    requirements: lines(1, 'requirement'),
    evaluationCriteria: lines(2, 'evaluation criteria'),
    submissionInstructions: lines(1, 'instruction'),
    milestones: lines(2, 'milestones'),
    referenceRepo: z.string().trim().refine((v) => v === '' || isRepoUrl(v), 'Use a GitHub, GitLab or Bitbucket URL'),
    referenceFigma: z.string().trim().refine((v) => v === '' || isFigmaUrl(v), 'Use a figma.com URL'),
    vacancyId: z.string(),
    recruitmentOpportunity: z.boolean(),
  })
  .refine((v) => v.maxEffortHours >= v.estimatedHours, { path: ['maxEffortHours'], message: 'Effort cap must be ≥ estimated hours' })
  .refine((v) => v.compensationType === 'unpaid' || v.compensationAmount > 0, { path: ['compensationAmount'], message: 'Enter an amount for paid challenges and bounties' })
  .refine((v) => v.compensationType !== 'unpaid' || v.category === 'open-source', { path: ['compensationType'], message: 'Only open-source challenges may be unpaid' })
  .refine((v) => v.category !== 'hiring' || v.recruitmentOpportunity, { path: ['recruitmentOpportunity'], message: 'Hiring challenges must have a recruitment opportunity' })

export type ChallengeFormValues = z.infer<typeof challengeSchema>

const split = (v: string, sep = '\n') => v.split(sep).map((s) => s.trim()).filter(Boolean)

export function toChallengeInput(v: ChallengeFormValues): ChallengeInput {
  return {
    title: v.title.trim(),
    summary: v.summary.trim(),
    description: v.description.trim(),
    field: v.field,
    category: v.category,
    difficulty: v.difficulty,
    technologies: split(v.technologies, ','),
    estimatedHours: v.estimatedHours,
    maxEffortHours: v.maxEffortHours,
    compensation: { type: v.compensationType, amount: v.compensationType === 'unpaid' ? 0 : v.compensationAmount, currency: v.currency },
    deadline: new Date(`${v.deadline}T23:59:00`).toISOString(),
    quizId: v.quizId,
    requirements: split(v.requirements),
    evaluationCriteria: split(v.evaluationCriteria),
    submissionInstructions: split(v.submissionInstructions),
    milestones: split(v.milestones),
    referenceRepo: v.referenceRepo || undefined,
    referenceFigma: v.referenceFigma || undefined,
    vacancyId: v.vacancyId && v.vacancyId !== 'none' ? v.vacancyId : undefined,
    recruitmentOpportunity: v.recruitmentOpportunity,
  }
}

export function fromChallenge(c: Challenge): ChallengeFormValues {
  return {
    title: c.title,
    summary: c.summary,
    description: c.description,
    field: c.field,
    category: c.category,
    difficulty: c.difficulty,
    technologies: c.technologies.join(', '),
    estimatedHours: c.estimatedHours,
    maxEffortHours: c.maxEffortHours,
    compensationType: c.compensation.type,
    compensationAmount: c.compensation.amount,
    currency: c.compensation.currency,
    deadline: c.deadline.slice(0, 10),
    quizId: c.quizId,
    requirements: c.requirements.join('\n'),
    evaluationCriteria: c.evaluationCriteria.join('\n'),
    submissionInstructions: c.submissionInstructions.join('\n'),
    milestones: c.milestones.join('\n'),
    referenceRepo: c.referenceRepo ?? '',
    referenceFigma: c.referenceFigma ?? '',
    vacancyId: c.vacancyId ?? 'none',
    recruitmentOpportunity: c.recruitmentOpportunity,
  }
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

export const EMPTY_CHALLENGE: ChallengeFormValues = {
  title: '',
  summary: '',
  description: '',
  field: 'Frontend',
  category: 'hiring',
  difficulty: 'intermediate',
  technologies: '',
  estimatedHours: 6,
  maxEffortHours: 8,
  compensationType: 'paid',
  compensationAmount: 300,
  currency: 'EUR',
  deadline: inDays(30),
  quizId: '',
  requirements: '',
  evaluationCriteria: '',
  submissionInstructions: '',
  milestones: '',
  referenceRepo: '',
  referenceFigma: '',
  vacancyId: 'none',
  recruitmentOpportunity: true,
}

export function sampleChallenge(vacancyId?: string): ChallengeFormValues {
  return {
    ...EMPTY_CHALLENGE,
    title: 'Build a real-time grid alerts panel',
    summary: 'Build a React panel that streams grid alerts, groups them by severity and lets operators acknowledge them.',
    description:
      'Grid operators currently refresh a table to see new alerts. Build a React + TypeScript panel that subscribes to the provided mock WebSocket feed, groups alerts by severity and substation, supports keyboard-driven acknowledgement, and stays responsive with 500+ alerts per minute. A mock server and design notes are included in the starter repository.',
    field: 'Frontend',
    category: 'hiring',
    difficulty: 'intermediate',
    technologies: 'React, TypeScript, WebSockets, Testing Library',
    estimatedHours: 6,
    maxEffortHours: 8,
    compensationType: 'paid',
    compensationAmount: 350,
    quizId: 'quiz-react',
    requirements: 'Pass the React qualification quiz (70%+)\nComfortable with TypeScript and React hooks\nNode.js 20+ installed locally',
    evaluationCriteria: 'Correct real-time behaviour under load\nAccessible keyboard interactions\nClean component architecture\nTests for grouping and acknowledgement\nClear PR write-up',
    submissionInstructions: 'Fork the starter repository\nOpen a pull request with screenshots and a short demo GIF\nSubmit the PR URL and your technical explanation in POW',
    milestones: 'Connect to the mock WebSocket feed\nGroup alerts by severity and substation\nImplement acknowledgement with keyboard support\nOptimise rendering for high alert volume\nWrite tests and PR summary',
    referenceRepo: 'https://github.com/pow-demo/novagrid-alerts-panel',
    vacancyId: vacancyId ?? 'none',
    recruitmentOpportunity: true,
  }
}

export function toApiChallenge(v: ChallengeFormValues, publish: boolean): ChallengeIn {
  return {
    title: v.title.trim(),
    summary: v.summary.trim(),
    description: v.description.trim(),
    field: v.field,
    category: v.category,
    difficulty: v.difficulty,
    technologies: split(v.technologies, ','),
    estimated_hours: v.estimatedHours,
    max_effort_hours: v.maxEffortHours,
    compensation_type: v.compensationType,
    compensation_amount: v.compensationType === 'unpaid' ? 0 : v.compensationAmount,
    compensation_currency: v.currency,
    deadline: new Date(`${v.deadline}T23:59:00`).toISOString(),
    quiz_id: v.quizId,
    requirements: split(v.requirements),
    evaluation_criteria: split(v.evaluationCriteria),
    submission_instructions: split(v.submissionInstructions),
    milestones: split(v.milestones),
    reference_repo: v.referenceRepo.trim(),
    reference_figma: v.referenceFigma.trim(),
    recruitment_opportunity: v.recruitmentOpportunity,
    publish,
  }
}

export function fromApiChallenge(c: ChallengeDetailOut): ChallengeFormValues {
  return {
    ...EMPTY_CHALLENGE,
    title: c.title,
    summary: c.summary,
    description: c.description,
    field: c.field as EngineeringField,
    category: c.category as ChallengeCategory,
    difficulty: c.difficulty as Difficulty,
    technologies: c.technologies.join(', '),
    estimatedHours: c.estimated_hours,
    maxEffortHours: c.max_effort_hours,
    compensationType: c.compensation.type as ChallengeFormValues['compensationType'],
    compensationAmount: Number(c.compensation.amount),
    currency: c.compensation.currency as ChallengeFormValues['currency'],
    deadline: c.deadline.slice(0, 10),
    quizId: c.quiz.quiz_id,
    requirements: c.requirements.join('\n'),
    evaluationCriteria: c.evaluation_criteria.join('\n'),
    submissionInstructions: c.submission_instructions.join('\n'),
    milestones: c.milestones.map((m) => m.title).join('\n'),
    referenceRepo: c.reference_repo,
    referenceFigma: c.reference_figma,
    recruitmentOpportunity: c.recruitment_opportunity,
  }
}

export function toCheckInput(v: ChallengeFormValues, id?: number): ChallengeCheckIn {
  return {
    id: id ?? null,
    title: v.title ?? '',
    summary: v.summary ?? '',
    description: v.description ?? '',
    category: v.category,
    compensation_type: v.compensationType,
    compensation_amount: Number.isFinite(v.compensationAmount) ? v.compensationAmount : 0,
    max_effort_hours: Number.isFinite(v.maxEffortHours) ? Math.max(0, v.maxEffortHours) : 0,
    estimated_hours: Number.isFinite(v.estimatedHours) ? Math.max(0, v.estimatedHours) : 0,
  }
}
