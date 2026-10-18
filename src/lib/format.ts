import type {
  ApplicationStatus,
  Availability,
  ChallengeCategory,
  Compensation,
  Difficulty,
  RecruitmentStage,
  ReportStatus,
  Role,
  RubricKey,
  SubmissionStatus,
} from '@/types'

export function formatMoney(c: Compensation): string {
  if (c.type === 'unpaid' || c.amount === 0) return 'Unpaid'
  const value = new Intl.NumberFormat('en-GB', { style: 'currency', currency: c.currency, maximumFractionDigits: 0 }).format(c.amount)
  return c.type === 'bounty' ? `${value} bounty` : value
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(iso).toLocaleDateString('en-GB', opts)
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.round((now - new Date(iso).getTime()) / 1000)
  if (diff < 0) return formatDate(iso)
  if (diff < 60) return 'just now'
  const m = Math.floor(diff / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return formatDate(iso)
}

export function daysUntil(iso: string, now = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - now) / 86_400_000)
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

export const ROLE_LABEL: Record<Role, string> = {
  engineer: 'Engineer',
  company: 'Company',
  reviewer: 'Company Reviewer',
  recruiter: 'Recruiter',
  admin: 'Platform Admin',
}

export const ROLE_HOME: Record<Role, string> = {
  engineer: '/engineer',
  company: '/company',
  reviewer: '/reviewer',
  recruiter: '/recruiter',
  admin: '/admin',
}

export const CATEGORY_LABEL: Record<ChallengeCategory, string> = {
  hiring: 'Hiring Challenge',
  paid: 'Paid Contribution',
  'open-source': 'Open-Source / Sponsored',
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  expert: 'Expert',
}

export const SUBMISSION_LABEL: Record<SubmissionStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  'under-review': 'Under Review',
  'revision-requested': 'Revision Requested',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

export const APPLICATION_LABEL: Record<ApplicationStatus, string> = {
  applied: 'Applied · quiz pending',
  qualified: 'Qualified',
  submitted: 'Solution submitted',
  completed: 'Completed',
  'not-selected': 'Not selected',
  withdrawn: 'Withdrawn',
}

export const STAGE_LABEL: Record<RecruitmentStage, string> = {
  qualified: 'Qualified',
  'challenge-completed': 'Challenge Completed',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  'open-to-work': 'Open to full-time roles',
  freelance: 'Available for freelance',
  internship: 'Looking for an internship',
  'not-available': 'Not currently available',
}

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: 'Open',
  investigating: 'Investigating',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
}

export const RUBRIC: { key: RubricKey; label: string; hint: string }[] = [
  { key: 'correctness', label: 'Technical correctness', hint: 'Does the solution actually solve the problem?' },
  { key: 'codeQuality', label: 'Code quality', hint: 'Readability, structure, idiomatic use of tools' },
  { key: 'problemSolving', label: 'Problem solving', hint: 'Diagnosis, trade-offs, creativity' },
  { key: 'testing', label: 'Testing', hint: 'Coverage of meaningful cases' },
  { key: 'documentation', label: 'Documentation', hint: 'PR description, comments, write-up' },
  { key: 'communication', label: 'Communication', hint: 'Clarity of explanation and reasoning' },
]

export function rubricAverage(scores: Record<RubricKey, number>): number {
  const values = Object.values(scores)
  return Math.round((values.reduce((a, b) => a + b, 0) / (values.length * 5)) * 100)
}

export function verificationUrl(id: string) {
  return `${window.location.origin}/verify/${id}`
}
