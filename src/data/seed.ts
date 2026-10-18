import type {
  Application,
  Certificate,
  Challenge,
  ChallengeSubmission,
  Company,
  EngineerProfile,
  Evaluation,
  Integration,
  InterviewInvitation,
  Notification,
  QuizAttempt,
  RecruitmentApplication,
  Report,
  User,
  Vacancy,
} from '@/types'
import { companies, vacancies } from './companies'
import { engineers, users } from './people'
import { challenges } from './challenges'
import {
  applications,
  attempts,
  certificates,
  evaluations,
  integrations,
  invitations,
  notifications,
  recruitment,
  reports,
  submissions,
} from './activity'

export interface DataState {
  users: User[]
  engineers: EngineerProfile[]
  companies: Company[]
  vacancies: Vacancy[]
  challenges: Challenge[]
  applications: Application[]
  attempts: QuizAttempt[]
  submissions: ChallengeSubmission[]
  evaluations: Evaluation[]
  certificates: Certificate[]
  recruitment: RecruitmentApplication[]
  invitations: InterviewInvitation[]
  notifications: Notification[]
  integrations: Integration[]
  reports: Report[]
  saved: Record<string, string[]>
}

export function buildSeed(): DataState {
  return structuredClone({
    users,
    engineers,
    companies,
    vacancies,
    challenges,
    applications,
    attempts,
    submissions,
    evaluations,
    certificates,
    recruitment,
    invitations,
    notifications,
    integrations,
    reports,
    saved: { 'u-eng-yasmine': ['ch-spring-api', 'ch-ml-inference'] },
  })
}
