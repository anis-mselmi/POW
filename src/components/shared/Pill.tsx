import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { ApplicationStatus, ChallengeCategory, ChallengeStatus, Difficulty, InvitationStatus, RecruitmentStage, ReportStatus, SubmissionStatus } from '@/types'
import { APPLICATION_LABEL, CATEGORY_LABEL, DIFFICULTY_LABEL, REPORT_STATUS_LABEL, STAGE_LABEL, SUBMISSION_LABEL } from '@/lib/format'

export type Tone = 'neutral' | 'blue' | 'teal' | 'green' | 'amber' | 'red' | 'violet'

const TONES: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground ring-border',
  blue: 'bg-blue-500/10 text-blue-700 ring-blue-500/20 dark:text-blue-300',
  teal: 'bg-teal-500/10 text-teal-700 ring-teal-500/25 dark:text-teal-300',
  green: 'bg-green-500/10 text-green-700 ring-green-500/20 dark:text-green-300',
  amber: 'bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300',
  red: 'bg-red-500/10 text-red-700 ring-red-500/20 dark:text-red-300',
  violet: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300',
}

export function Pill({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

const SUBMISSION_TONE: Record<SubmissionStatus, Tone> = {
  draft: 'neutral',
  submitted: 'blue',
  'under-review': 'violet',
  'revision-requested': 'amber',
  accepted: 'green',
  rejected: 'red',
}
export const SubmissionBadge = ({ status }: { status: SubmissionStatus }) => (
  <Pill tone={SUBMISSION_TONE[status]} dot>
    {SUBMISSION_LABEL[status]}
  </Pill>
)

const STAGE_TONE: Record<RecruitmentStage, Tone> = {
  qualified: 'neutral',
  'challenge-completed': 'blue',
  shortlisted: 'violet',
  interview: 'teal',
  offer: 'amber',
  hired: 'green',
  rejected: 'red',
}
export const StageBadge = ({ stage }: { stage: RecruitmentStage }) => (
  <Pill tone={STAGE_TONE[stage]} dot>
    {STAGE_LABEL[stage]}
  </Pill>
)

const DIFF_TONE: Record<Difficulty, Tone> = { beginner: 'green', intermediate: 'blue', advanced: 'amber', expert: 'red' }
export const DifficultyBadge = ({ difficulty }: { difficulty: Difficulty }) => <Pill tone={DIFF_TONE[difficulty]}>{DIFFICULTY_LABEL[difficulty]}</Pill>

const CAT_TONE: Record<ChallengeCategory, Tone> = { hiring: 'blue', paid: 'teal', 'open-source': 'violet' }
export const CategoryBadge = ({ category }: { category: ChallengeCategory }) => <Pill tone={CAT_TONE[category]}>{CATEGORY_LABEL[category]}</Pill>

const APP_TONE: Record<ApplicationStatus, Tone> = { applied: 'amber', qualified: 'teal', submitted: 'blue', completed: 'green', 'not-selected': 'red', withdrawn: 'neutral' }
export const ApplicationBadge = ({ status }: { status: ApplicationStatus }) => (
  <Pill tone={APP_TONE[status]} dot>
    {APPLICATION_LABEL[status]}
  </Pill>
)

const REPORT_TONE: Record<ReportStatus, Tone> = { open: 'amber', investigating: 'violet', resolved: 'green', dismissed: 'neutral' }
export const ReportStatusBadge = ({ status }: { status: ReportStatus }) => (
  <Pill tone={REPORT_TONE[status]} dot>
    {REPORT_STATUS_LABEL[status]}
  </Pill>
)

const CH_STATUS_TONE: Record<ChallengeStatus, Tone> = { draft: 'neutral', published: 'green', archived: 'amber' }
export const ChallengeStatusBadge = ({ status }: { status: ChallengeStatus }) => (
  <Pill tone={CH_STATUS_TONE[status]} dot>
    {status[0].toUpperCase() + status.slice(1)}
  </Pill>
)

const INV_TONE: Record<InvitationStatus, Tone> = { pending: 'amber', accepted: 'green', declined: 'neutral' }
export const InvitationBadge = ({ status }: { status: InvitationStatus }) => (
  <Pill tone={INV_TONE[status]} dot>
    {status[0].toUpperCase() + status.slice(1)}
  </Pill>
)
