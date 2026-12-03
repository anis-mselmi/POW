export type Role = 'engineer' | 'company' | 'reviewer' | 'recruiter' | 'admin'

export type ThemePreference = 'light' | 'dark' | 'system'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  title: string
  avatarColor: string
  companyId?: string
  engineerId?: string
  isDemo: boolean
  createdAt: string
}

export type Proficiency = 'beginner' | 'intermediate' | 'advanced' | 'expert'

export interface Skill {
  name: string
  level: Proficiency
}

export type Availability = 'open-to-work' | 'freelance' | 'internship' | 'not-available'

export type EducationLevel = 'Bachelor' | 'Master' | 'Engineering Degree' | 'PhD' | 'Bootcamp' | 'Self-taught'

export interface ProfileLinks {
  github?: string
  gitlab?: string
  figma?: string
  linkedin?: string
  portfolio?: string
}

export interface EngineerProfile {
  id: string
  userId: string
  fullName: string
  headline: string
  specialization: EngineeringField
  university: string
  educationLevel: EducationLevel
  skills: Skill[]
  bio: string
  location: string
  links: ProfileLinks
  availability: Availability
  interests: EngineeringField[]
  preferredDifficulty: Difficulty
  avatarColor: string
}

export type VerificationStatus = 'verified' | 'pending' | 'unverified' | 'suspended'

export interface Company {
  id: string
  name: string
  initials: string
  color: string
  industry: string
  size: string
  location: string
  description: string
  website: string
  founded: number
  verification: VerificationStatus
}

export type EngineeringField =
  | 'Backend'
  | 'Frontend'
  | 'Full-stack'
  | 'Data & ML'
  | 'DevOps & Cloud'
  | 'Product Design'
  | 'QA & Testing'
  | 'Mobile'

export type ChallengeCategory = 'hiring' | 'paid' | 'open-source'

export type Difficulty = 'beginner' | 'intermediate' | 'advanced' | 'expert'

export type ChallengeStatus = 'draft' | 'published' | 'archived'

export interface Compensation {
  type: 'paid' | 'unpaid' | 'bounty'
  amount: number
  currency: 'EUR' | 'USD' | 'TND'
}

export interface Challenge {
  id: string
  companyId: string
  title: string
  summary: string
  description: string
  field: EngineeringField
  category: ChallengeCategory
  difficulty: Difficulty
  technologies: string[]
  estimatedHours: number
  maxEffortHours: number
  compensation: Compensation
  deadline: string
  baseApplicants: number
  quizId: string
  requirements: string[]
  evaluationCriteria: string[]
  submissionInstructions: string[]
  milestones: string[]
  referenceRepo?: string
  referenceFigma?: string
  vacancyId?: string
  recruitmentOpportunity: boolean
  status: ChallengeStatus
  reviewerName: string
  reviewerTitle: string
  createdAt: string
  updatedAt: string
}

export type QuizTopic =
  | 'Java'
  | 'Spring Boot'
  | 'Python'
  | 'React'
  | 'TypeScript'
  | 'SQL'
  | 'Git'
  | 'Machine Learning'
  | 'UX & Design'

export type QuestionType = 'single' | 'multiple' | 'code'

export interface QuestionOption {
  id: string
  text: string
}

export interface Question {
  id: string
  type: QuestionType
  prompt: string
  code?: string
  options: QuestionOption[]
  correct: string[]
  explanation: string
}

export interface QualificationQuiz {
  id: string
  topic: QuizTopic
  title: string
  description: string
  timeLimitSec: number
  passingScore: number
  maxAttempts: number
  questions: Question[]
}

export type QuizAnswers = Record<string, string[]>

export interface QuizAttempt {
  id: string
  quizId: string
  challengeId: string
  engineerId: string
  answers: QuizAnswers
  score: number
  correctCount: number
  total: number
  passed: boolean
  timedOut: boolean
  startedAt: string
  completedAt: string
}

export type ApplicationStatus = 'applied' | 'qualified' | 'submitted' | 'completed' | 'not-selected' | 'withdrawn'

export interface Application {
  id: string
  challengeId: string
  engineerId: string
  status: ApplicationStatus
  motivation: string
  appliedAt: string
  updatedAt: string
}

export type SubmissionStatus = 'draft' | 'submitted' | 'under-review' | 'revision-requested' | 'accepted' | 'rejected'

export interface StatusEvent<S extends string = string> {
  status: S
  at: string
  by: string
  note?: string
}

export interface ChallengeSubmission {
  id: string
  challengeId: string
  engineerId: string
  status: SubmissionStatus
  prUrl: string
  repoUrl: string
  figmaUrl: string
  explanation: string
  supportingLinks: string[]
  milestonesDone: string[]
  history: StatusEvent<SubmissionStatus>[]
  /** Server-side evidence checks (live mode only). Absent in demo mode. */
  evidenceChecks?: EvidenceCheck[]
  createdAt: string
  updatedAt: string
}

export interface PrEvidenceResult {
  id: string
  url: string
  repository: string
  number: number
  accessible: boolean
  accessNote: string
  tokenUsed: 'your-github-oauth-token' | 'server-token' | 'unauthenticated'
  author: { login: string; id: string } | null
  connectedAccount: { login: string | null } | null
  authorship: 'opened-by-connected-account' | 'author-mismatch' | 'unverified-no-connected-account' | 'unknown-inaccessible'
  repoMatchesChallenge: boolean | null
  expectedRepository: string | null
  state: string | null
  merged: boolean | null
  mergedAt: string | null
  reviews: { approved: number; changesRequested: number; commented: number } | null
  commits: { total: number; byConnectedAccount: number | null } | null
  title: string | null
  checkedAt: string
  statements: string[]
}

export interface FigmaEvidenceResult {
  id: string
  url: string
  fileKey: string
  accessible: boolean
  accessNote: string
  fileName: string | null
  lastTouchedAt: string | null
  versionCount: number | null
  contributorVersions: number | null
  authorship: 'connected-account-saved-versions' | 'unverified-authorship' | 'figma-not-connected' | 'unknown-inaccessible'
  checkedAt: string
  statements: string[]
}

export type EvidenceCheck = { kind: 'github-pr'; result: PrEvidenceResult } | { kind: 'figma-file'; result: FigmaEvidenceResult } | { kind: 'error'; url: string; message: string; checkedAt: string }

export type RubricKey = 'correctness' | 'codeQuality' | 'problemSolving' | 'testing' | 'documentation' | 'communication'

export type RubricScores = Record<RubricKey, number>

export type ReviewDecision = 'accepted' | 'revision-requested' | 'rejected'

export interface Evaluation {
  id: string
  submissionId: string
  reviewerId: string
  reviewerName: string
  scores: RubricScores
  feedback: string
  decision: ReviewDecision
  recommendInterview: boolean
  createdAt: string
}

export interface Certificate {
  id: string
  submissionId: string
  engineerId: string
  companyId: string
  challengeId: string
  challengeTitle: string
  summary: string
  technologies: string[]
  reviewerId: string
  reviewerName: string
  overallScore: number
  issuedAt: string
  status: 'valid' | 'revoked'
}

export interface Vacancy {
  id: string
  companyId: string
  title: string
  location: string
  employmentType: 'Full-time' | 'Part-time' | 'Internship' | 'Contract'
  salaryRange: string
  description: string
  open: boolean
}

export type RecruitmentStage = 'qualified' | 'challenge-completed' | 'shortlisted' | 'interview' | 'offer' | 'hired' | 'rejected'

export interface RecruitmentApplication {
  id: string
  engineerId: string
  companyId: string
  challengeId?: string
  vacancyId?: string
  stage: RecruitmentStage
  notes: string
  history: StatusEvent<RecruitmentStage>[]
  updatedAt: string
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined'

export interface InterviewInvitation {
  id: string
  recruitmentId: string
  engineerId: string
  companyId: string
  vacancyId?: string
  recruiterName: string
  scheduledAt: string
  format: 'video' | 'onsite' | 'phone'
  message: string
  status: InvitationStatus
  createdAt: string
  respondedAt?: string
}

export type NotificationKind =
  | 'application'
  | 'quiz'
  | 'unlock'
  | 'submission'
  | 'feedback'
  | 'accepted'
  | 'certificate'
  | 'interview'
  | 'recruitment'
  | 'moderation'
  | 'system'

export interface Notification {
  id: string
  userId: string
  kind: NotificationKind
  title: string
  body: string
  link?: string
  read: boolean
  createdAt: string
}

export type IntegrationProvider = 'github' | 'gitlab' | 'figma' | 'linkedin'

export interface IntegrationMetadata {
  label: string
  value: string
}

export interface Integration {
  id: string
  engineerId: string
  provider: IntegrationProvider
  url: string
  linked: boolean
  linkedAt?: string
  metadata: IntegrationMetadata[]
}

export type ReportType = 'challenge' | 'user' | 'dispute' | 'company-verification'

export type ReportStatus = 'open' | 'investigating' | 'resolved' | 'dismissed'

export interface Report {
  id: string
  type: ReportType
  targetId: string
  targetLabel: string
  reason: string
  details: string
  reporterId: string
  reporterName: string
  status: ReportStatus
  resolutionNote?: string
  createdAt: string
  updatedAt: string
}

export interface MatchResult {
  score: number
  matched: string[]
  missing: string[]
  suggestions: string[]
  explanation: string
  breakdown: { label: string; score: number; weight: number }[]
}
