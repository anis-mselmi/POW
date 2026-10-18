import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type {
  Challenge,
  ChallengeStatus,
  ChallengeSubmission,
  EngineerProfile,
  EvidenceCheck,
  IntegrationProvider,
  InterviewInvitation,
  Notification,
  QuizAnswers,
  QuizAttempt,
  RecruitmentApplication,
  RecruitmentStage,
  Report,
  ReportStatus,
  ReviewDecision,
  Role,
  RubricScores,
  ThemePreference,
  User,
  VerificationStatus,
} from '@/types'
import { buildSeed, type DataState } from '@/data/seed'
import { quizById } from '@/data/quizzes'
import { gradeQuiz, getRetakeStatus } from '@/lib/quiz'
import { autoAdvance, canIssueCertificate, canMoveStage, canTransitionSubmission, isChallengeOpen, nextCertificateId } from '@/lib/workflow'
import { computeMatch } from '@/lib/matching'
import { rubricAverage, STAGE_LABEL } from '@/lib/format'
import { isProviderUrl } from '@/lib/validation'
import { nowIso, uid } from '@/lib/ids'

export const STORAGE_KEY = 'skillbridge-ai'
export const STORAGE_VERSION = 1

export interface ActionResult {
  ok: boolean
  error?: string
  id?: string
}

const fail = (error: string): ActionResult => ({ ok: false, error })
const ok = (id?: string): ActionResult => ({ ok: true, id })

export type ChallengeInput = Pick<
  Challenge,
  | 'title'
  | 'summary'
  | 'description'
  | 'field'
  | 'category'
  | 'difficulty'
  | 'technologies'
  | 'estimatedHours'
  | 'maxEffortHours'
  | 'compensation'
  | 'deadline'
  | 'quizId'
  | 'requirements'
  | 'evaluationCriteria'
  | 'submissionInstructions'
  | 'milestones'
  | 'referenceRepo'
  | 'referenceFigma'
  | 'vacancyId'
  | 'recruitmentOpportunity'
>

export interface SubmissionInput {
  prUrl: string
  repoUrl: string
  figmaUrl: string
  explanation: string
  supportingLinks: string[]
}

export interface EvaluationInput {
  scores: RubricScores
  feedback: string
  decision: ReviewDecision
  recommendInterview: boolean
}

export interface RegisterInput {
  name: string
  email: string
  role: Role
  companyName?: string
}

export interface ReportInput {
  type: Report['type']
  targetId: string
  targetLabel: string
  reason: string
  details: string
}

interface SessionState {
  currentUserId: string | null
  theme: ThemePreference
}

interface Actions {
  login: (userId: string) => ActionResult
  logout: () => void
  register: (input: RegisterInput) => ActionResult
  updateUser: (userId: string, patch: Partial<Pick<User, 'name' | 'email' | 'title'>>) => void
  setTheme: (theme: ThemePreference) => void
  resetDemo: () => void

  updateEngineerProfile: (engineerId: string, patch: Partial<Omit<EngineerProfile, 'id' | 'userId'>>) => ActionResult
  toggleSaved: (challengeId: string) => boolean

  applyToChallenge: (challengeId: string, motivation: string) => ActionResult
  submitQuizAttempt: (challengeId: string, answers: QuizAnswers, startedAt: string, timedOut?: boolean) => ActionResult
  toggleMilestone: (challengeId: string, milestone: string) => ActionResult
  saveSubmissionDraft: (challengeId: string, input: SubmissionInput) => ActionResult
  submitSolution: (challengeId: string, input: SubmissionInput) => ActionResult
  attachEvidenceChecks: (challengeId: string, checks: EvidenceCheck[]) => ActionResult

  startReview: (submissionId: string) => ActionResult
  evaluateSubmission: (submissionId: string, input: EvaluationInput) => ActionResult
  approveCertificate: (submissionId: string) => ActionResult

  saveChallenge: (input: ChallengeInput, publish: boolean, existingId?: string) => ActionResult
  setChallengeStatus: (challengeId: string, status: ChallengeStatus) => ActionResult

  addToPipeline: (engineerId: string, stage?: RecruitmentStage) => ActionResult
  shortlistCandidate: (recruitmentId: string) => ActionResult
  inviteToInterview: (recruitmentId: string, input: Pick<InterviewInvitation, 'scheduledAt' | 'format' | 'message'>) => ActionResult
  respondToInvitation: (invitationId: string, accept: boolean) => ActionResult
  moveRecruitmentStage: (recruitmentId: string, stage: RecruitmentStage, note?: string) => ActionResult

  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void

  linkIntegration: (provider: IntegrationProvider, url: string) => ActionResult
  unlinkIntegration: (provider: IntegrationProvider) => ActionResult

  createReport: (input: ReportInput) => ActionResult
  updateReportStatus: (reportId: string, status: ReportStatus, note?: string) => ActionResult
  setCompanyVerification: (companyId: string, status: VerificationStatus) => ActionResult
}

export type AppState = DataState & SessionState & Actions

type NotificationDraft = Omit<Notification, 'id' | 'userId' | 'read' | 'createdAt'>

function initialData(): DataState & SessionState {
  return { ...buildSeed(), currentUserId: null, theme: 'system' }
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const me = () => get().users.find((u) => u.id === get().currentUserId)
      const myEngineer = () => {
        const u = me()
        return u?.role === 'engineer' ? get().engineers.find((e) => e.id === u.engineerId) : undefined
      }
      const engineerUserId = (engineerId: string) => get().engineers.find((e) => e.id === engineerId)?.userId
      const companyUserIds = (companyId: string, roles: Role[]) =>
        get()
          .users.filter((u) => u.companyId === companyId && roles.includes(u.role))
          .map((u) => u.id)

      const notify = (userIds: (string | undefined)[], draft: NotificationDraft) => {
        const created = nowIso()
        const items = [...new Set(userIds.filter((x): x is string => !!x))].map<Notification>((userId) => ({
          ...draft,
          id: uid('n'),
          userId,
          read: false,
          createdAt: created,
        }))
        if (items.length) set((s) => ({ notifications: [...items, ...s.notifications] }))
      }

      const upsertRecruitment = (engineerId: string, challenge: Challenge, target: 'qualified' | 'challenge-completed', note?: string) => {
        const existing = get().recruitment.find((r) => r.engineerId === engineerId && r.companyId === challenge.companyId)
        const at = nowIso()
        if (!existing) {
          const record: RecruitmentApplication = {
            id: uid('r'),
            engineerId,
            companyId: challenge.companyId,
            challengeId: challenge.id,
            vacancyId: challenge.vacancyId,
            stage: target,
            notes: note ?? '',
            history: [{ status: target, at, by: 'System', note: `Automatic: ${challenge.title}` }],
            updatedAt: at,
          }
          set((s) => ({ recruitment: [record, ...s.recruitment] }))
          return record
        }
        const next = autoAdvance(existing.stage, target)
        if (next === existing.stage && !note) return existing
        const updated: RecruitmentApplication = {
          ...existing,
          stage: next,
          challengeId: existing.challengeId ?? challenge.id,
          vacancyId: existing.vacancyId ?? challenge.vacancyId,
          notes: note ? [existing.notes, note].filter(Boolean).join('\n') : existing.notes,
          history: next !== existing.stage ? [...existing.history, { status: next, at, by: 'System', note: `Automatic: ${challenge.title}` }] : existing.history,
          updatedAt: at,
        }
        set((s) => ({ recruitment: s.recruitment.map((r) => (r.id === existing.id ? updated : r)) }))
        return updated
      }

      const upsertSubmission = (challengeId: string, engineerId: string, patch: Partial<ChallengeSubmission>) => {
        const existing = get().submissions.find((s) => s.challengeId === challengeId && s.engineerId === engineerId)
        const at = nowIso()
        if (existing) {
          const updated = { ...existing, ...patch, updatedAt: at }
          set((s) => ({ submissions: s.submissions.map((x) => (x.id === existing.id ? updated : x)) }))
          return updated
        }
        const eng = get().engineers.find((e) => e.id === engineerId)
        const created: ChallengeSubmission = {
          id: uid('s'),
          challengeId,
          engineerId,
          status: 'draft',
          prUrl: '',
          repoUrl: '',
          figmaUrl: '',
          explanation: '',
          supportingLinks: [],
          milestonesDone: [],
          history: [{ status: 'draft', at, by: eng?.fullName ?? 'Engineer' }],
          createdAt: at,
          updatedAt: at,
          ...patch,
        }
        set((s) => ({ submissions: [created, ...s.submissions] }))
        return created
      }

      const reviewerFor = (submissionId: string) => {
        const u = me()
        const sub = get().submissions.find((s) => s.id === submissionId)
        const ch = sub && get().challenges.find((c) => c.id === sub.challengeId)
        if (!u || u.role !== 'reviewer') return { error: 'Switch to a company reviewer account to review submissions.' }
        if (!sub || !ch) return { error: 'Submission not found.' }
        if (u.companyId !== ch.companyId) return { error: 'You can only review submissions for your company’s challenges.' }
        return { u, sub, ch }
      }

      const recruiterRecord = (recruitmentId: string) => {
        const u = me()
        const rec = get().recruitment.find((r) => r.id === recruitmentId)
        if (!u || (u.role !== 'recruiter' && u.role !== 'company')) return { error: 'Switch to a recruiter account to manage candidates.' }
        if (!rec) return { error: 'Candidate record not found.' }
        if (rec.companyId !== u.companyId) return { error: 'This candidate belongs to another company’s pipeline.' }
        return { u, rec }
      }

      const setStage = (rec: RecruitmentApplication, stage: RecruitmentStage, by: string, note?: string) => {
        const at = nowIso()
        const updated: RecruitmentApplication = { ...rec, stage, updatedAt: at, history: [...rec.history, { status: stage, at, by, note }] }
        set((s) => ({ recruitment: s.recruitment.map((r) => (r.id === rec.id ? updated : r)) }))
        return updated
      }

      return {
        ...initialData(),

        login: (userId) => {
          if (!get().users.some((u) => u.id === userId)) return fail('Unknown demo account.')
          set({ currentUserId: userId })
          return ok(userId)
        },
        logout: () => set({ currentUserId: null }),

        register: ({ name, email, role, companyName }) => {
          if (get().users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return fail('An account with this email already exists in this demo.')
          const id = uid('u')
          const at = nowIso()
          const color = ['#2563EB', '#0D9488', '#7C3AED', '#DB2777', '#D97706'][get().users.length % 5]
          let companyId: string | undefined
          let engineerId: string | undefined
          if (role === 'engineer') {
            engineerId = uid('e')
            const profile: EngineerProfile = {
              id: engineerId,
              userId: id,
              fullName: name,
              headline: 'Engineer on SkillBridge AI',
              specialization: 'Full-stack',
              university: '',
              educationLevel: 'Bachelor',
              skills: [],
              bio: '',
              location: '',
              links: {},
              availability: 'open-to-work',
              interests: ['Full-stack'],
              preferredDifficulty: 'intermediate',
              avatarColor: color,
            }
            set((s) => ({ engineers: [...s.engineers, profile] }))
          } else if (role !== 'admin') {
            const cname = (companyName ?? '').trim()
            if (!cname) return fail('Company name is required for company accounts.')
            const found = get().companies.find((c) => c.name.toLowerCase() === cname.toLowerCase())
            if (found) companyId = found.id
            else {
              companyId = uid('c')
              set((s) => ({
                companies: [
                  ...s.companies,
                  {
                    id: companyId!,
                    name: cname,
                    initials: cname.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase(),
                    color,
                    industry: 'Not specified',
                    size: 'Not specified',
                    location: 'Not specified',
                    description: 'New company on SkillBridge AI. Verification pending.',
                    website: '',
                    founded: new Date().getFullYear(),
                    verification: 'pending',
                  },
                ],
                reports: [
                  {
                    id: uid('rep'),
                    type: 'company-verification',
                    targetId: companyId!,
                    targetLabel: cname,
                    reason: 'Verification request',
                    details: `Submitted at registration by ${name} (${email}).`,
                    reporterId: id,
                    reporterName: name,
                    status: 'open',
                    createdAt: at,
                    updatedAt: at,
                  },
                  ...s.reports,
                ],
              }))
            }
          }
          const titles: Record<Role, string> = {
            engineer: 'Engineer',
            company: `Company admin · ${companyName ?? ''}`,
            reviewer: `Reviewer · ${companyName ?? ''}`,
            recruiter: `Recruiter · ${companyName ?? ''}`,
            admin: 'Platform admin',
          }
          const user: User = { id, name, email, role, title: titles[role], avatarColor: color, companyId, engineerId, isDemo: false, createdAt: at }
          set((s) => ({ users: [...s.users, user], currentUserId: id }))
          notify([id], { kind: 'system', title: 'Welcome to SkillBridge AI', body: 'This is a prototype account stored only in your browser.', link: '/settings' })
          return ok(id)
        },

        updateUser: (userId, patch) => set((s) => ({ users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)) })),
        setTheme: (theme) => set({ theme }),
        resetDemo: () => {
          const { currentUserId, theme } = get()
          const fresh = buildSeed()
          set({ ...fresh, theme, currentUserId: fresh.users.some((u) => u.id === currentUserId) ? currentUserId : null })
        },

        updateEngineerProfile: (engineerId, patch) => {
          const u = me()
          if (!u || u.engineerId !== engineerId) return fail('You can only edit your own profile.')
          set((s) => ({
            engineers: s.engineers.map((e) => (e.id === engineerId ? { ...e, ...patch } : e)),
            users: patch.fullName ? s.users.map((x) => (x.id === u.id ? { ...x, name: patch.fullName! } : x)) : s.users,
          }))
          return ok(engineerId)
        },

        toggleSaved: (challengeId) => {
          const id = get().currentUserId
          if (!id) return false
          const list = get().saved[id] ?? []
          const saved = !list.includes(challengeId)
          set((s) => ({ saved: { ...s.saved, [id]: saved ? [...list, challengeId] : list.filter((x) => x !== challengeId) } }))
          return saved
        },

        applyToChallenge: (challengeId, motivation) => {
          const eng = myEngineer()
          const ch = get().challenges.find((c) => c.id === challengeId)
          if (!eng) return fail('Switch to an engineer account to apply.')
          if (!ch) return fail('Challenge not found.')
          if (!isChallengeOpen(ch)) return fail('This challenge is not accepting applications.')
          if (get().applications.some((a) => a.challengeId === challengeId && a.engineerId === eng.id)) return fail('You already applied to this challenge.')
          const at = nowIso()
          const id = uid('a')
          set((s) => ({ applications: [{ id, challengeId, engineerId: eng.id, status: 'applied', motivation, appliedAt: at, updatedAt: at }, ...s.applications] }))
          notify([eng.userId], { kind: 'application', title: 'Application submitted', body: `Next step: pass the qualification quiz for “${ch.title}”.`, link: `/quiz/${ch.id}` })
          notify(companyUserIds(ch.companyId, ['company', 'recruiter']), { kind: 'application', title: 'New application', body: `${eng.fullName} applied to “${ch.title}”.`, link: '/company' })
          return ok(id)
        },

        submitQuizAttempt: (challengeId, answers, startedAt, timedOut = false) => {
          const eng = myEngineer()
          const ch = get().challenges.find((c) => c.id === challengeId)
          if (!eng) return fail('Switch to an engineer account to take the quiz.')
          if (!ch) return fail('Challenge not found.')
          const quiz = quizById(ch.quizId)
          if (!quiz) return fail('Quiz not found.')
          const app = get().applications.find((a) => a.challengeId === challengeId && a.engineerId === eng.id)
          if (!app) return fail('Apply to the challenge before taking its qualification quiz.')
          const prior = get().attempts.filter((a) => a.challengeId === challengeId && a.engineerId === eng.id)
          const retake = getRetakeStatus(quiz, prior)
          if (!retake.allowed) return fail(retake.reason ?? 'No attempts remaining.')
          const grade = gradeQuiz(quiz, answers)
          const attempt: QuizAttempt = {
            id: uid('att'),
            quizId: quiz.id,
            challengeId,
            engineerId: eng.id,
            answers,
            score: grade.score,
            correctCount: grade.correctCount,
            total: grade.total,
            passed: grade.passed,
            timedOut,
            startedAt,
            completedAt: nowIso(),
          }
          set((s) => ({
            attempts: [...s.attempts, attempt],
            applications: grade.passed
              ? s.applications.map((a) => (a.id === app.id ? { ...a, status: 'qualified', updatedAt: attempt.completedAt } : a))
              : s.applications,
          }))
          if (grade.passed) {
            notify([eng.userId], { kind: 'unlock', title: `${quiz.topic} qualification passed`, body: `You scored ${grade.score}%. The workspace for “${ch.title}” is unlocked.`, link: `/workspace/${ch.id}` })
            if (ch.recruitmentOpportunity) {
              upsertRecruitment(eng.id, ch, 'qualified')
              notify(companyUserIds(ch.companyId, ['recruiter']), { kind: 'recruitment', title: 'New qualified candidate', body: `${eng.fullName} qualified for “${ch.title}”.`, link: '/recruiter/pipeline' })
            }
          } else {
            const left = quiz.maxAttempts - prior.length - 1
            notify([eng.userId], { kind: 'quiz', title: `${quiz.topic} qualification not passed`, body: `You scored ${grade.score}% (${quiz.passingScore}% required). ${left} attempt${left === 1 ? '' : 's'} left.`, link: `/quiz/${ch.id}/results` })
          }
          return ok(attempt.id)
        },

        toggleMilestone: (challengeId, milestone) => {
          const eng = myEngineer()
          if (!eng) return fail('Switch to an engineer account.')
          const existing = get().submissions.find((s) => s.challengeId === challengeId && s.engineerId === eng.id)
          const done = existing?.milestonesDone ?? []
          const next = done.includes(milestone) ? done.filter((m) => m !== milestone) : [...done, milestone]
          const sub = upsertSubmission(challengeId, eng.id, { milestonesDone: next })
          return ok(sub.id)
        },

        saveSubmissionDraft: (challengeId, input) => {
          const eng = myEngineer()
          if (!eng) return fail('Switch to an engineer account.')
          const existing = get().submissions.find((s) => s.challengeId === challengeId && s.engineerId === eng.id)
          if (existing && !['draft', 'revision-requested'].includes(existing.status)) return fail('This submission is locked while it is being reviewed.')
          const sub = upsertSubmission(challengeId, eng.id, input)
          return ok(sub.id)
        },

        submitSolution: (challengeId, input) => {
          const eng = myEngineer()
          const ch = get().challenges.find((c) => c.id === challengeId)
          if (!eng || !ch) return fail('Switch to an engineer account.')
          const passed = get().attempts.some((a) => a.challengeId === challengeId && a.engineerId === eng.id && a.passed)
          if (!passed) return fail('Pass the qualification quiz before submitting.')
          const existing = get().submissions.find((s) => s.challengeId === challengeId && s.engineerId === eng.id)
          const from = existing?.status ?? 'draft'
          if (!canTransitionSubmission(from, 'submitted', 'engineer')) return fail(`A submission cannot be submitted from status “${from}”.`)
          const at = nowIso()
          const base = existing ?? upsertSubmission(challengeId, eng.id, {})
          const sub = upsertSubmission(challengeId, eng.id, {
            ...input,
            status: 'submitted',
            history: [...base.history, { status: 'submitted', at, by: eng.fullName, note: from === 'revision-requested' ? 'Revised submission' : undefined }],
          })
          set((s) => ({
            applications: s.applications.map((a) => (a.challengeId === challengeId && a.engineerId === eng.id ? { ...a, status: 'submitted', updatedAt: at } : a)),
          }))
          notify([eng.userId], { kind: 'submission', title: 'Submission received', body: `Your solution to “${ch.title}” was submitted for review.`, link: `/workspace/${ch.id}` })
          notify(companyUserIds(ch.companyId, ['reviewer']), { kind: 'submission', title: 'Submission awaiting review', body: `${eng.fullName} — ${ch.title}`, link: `/reviewer/submissions/${sub.id}` })
          notify(companyUserIds(ch.companyId, ['company']), { kind: 'submission', title: 'New submission received', body: `${eng.fullName} submitted a solution to “${ch.title}”.`, link: '/company' })
          return ok(sub.id)
        },

        attachEvidenceChecks: (challengeId, checks) => {
          const eng = myEngineer()
          if (!eng) return fail('Switch to an engineer account.')
          const existing = get().submissions.find((s) => s.challengeId === challengeId && s.engineerId === eng.id)
          if (!existing) return fail('Submission not found.')
          upsertSubmission(challengeId, eng.id, { evidenceChecks: checks })
          return ok(existing.id)
        },

        startReview: (submissionId) => {
          const r = reviewerFor(submissionId)
          if ('error' in r) return fail(r.error!)
          if (!canTransitionSubmission(r.sub.status, 'under-review', 'reviewer')) return fail('Only newly submitted solutions can be moved to review.')
          upsertSubmission(r.sub.challengeId, r.sub.engineerId, {
            status: 'under-review',
            history: [...r.sub.history, { status: 'under-review', at: nowIso(), by: r.u.name }],
          })
          notify([engineerUserId(r.sub.engineerId)], { kind: 'feedback', title: 'Your submission is under review', body: `${r.u.name} started reviewing “${r.ch.title}”.`, link: `/workspace/${r.ch.id}` })
          return ok(submissionId)
        },

        evaluateSubmission: (submissionId, input) => {
          const r = reviewerFor(submissionId)
          if ('error' in r) return fail(r.error!)
          let sub = r.sub
          if (sub.status === 'submitted') {
            const res = get().startReview(submissionId)
            if (!res.ok) return res
            sub = get().submissions.find((s) => s.id === submissionId)!
          }
          if (!canTransitionSubmission(sub.status, input.decision, 'reviewer')) return fail(`Cannot move a submission from “${sub.status}” to “${input.decision}”.`)
          if (input.feedback.trim().length < 10) return fail('Please write at least a short feedback message.')
          const at = nowIso()
          const evaluation = { id: uid('ev'), submissionId, reviewerId: r.u.id, reviewerName: r.u.name, ...input, createdAt: at }
          set((s) => ({ evaluations: [...s.evaluations, evaluation] }))
          upsertSubmission(sub.challengeId, sub.engineerId, {
            status: input.decision,
            history: [...sub.history, { status: input.decision, at, by: r.u.name, note: input.feedback.slice(0, 140) }],
          })
          if (input.decision !== 'revision-requested') {
            set((s) => ({
              applications: s.applications.map((a) =>
                a.challengeId === sub.challengeId && a.engineerId === sub.engineerId ? { ...a, status: input.decision === 'accepted' ? 'completed' : 'not-selected', updatedAt: at } : a,
              ),
            }))
          }
          const engUser = engineerUserId(sub.engineerId)
          const eng = get().engineers.find((e) => e.id === sub.engineerId)
          const titles: Record<ReviewDecision, string> = {
            accepted: 'Contribution accepted',
            'revision-requested': 'Revision requested',
            rejected: 'Submission not accepted',
          }
          notify([engUser], { kind: input.decision === 'accepted' ? 'accepted' : 'feedback', title: titles[input.decision], body: `${r.u.name} reviewed “${r.ch.title}” (${rubricAverage(input.scores)}% overall).`, link: `/workspace/${r.ch.id}` })
          if (input.decision === 'accepted' && r.ch.recruitmentOpportunity) {
            upsertRecruitment(sub.engineerId, r.ch, 'challenge-completed', input.recommendInterview ? `Reviewer ${r.u.name} recommends an interview.` : undefined)
            notify(companyUserIds(r.ch.companyId, ['recruiter']), {
              kind: 'recruitment',
              title: input.recommendInterview ? 'Interview recommended' : 'Challenge completed',
              body: `${eng?.fullName} completed “${r.ch.title}”${input.recommendInterview ? ' and was recommended for an interview' : ''}.`,
              link: '/recruiter/pipeline',
            })
          }
          return ok(evaluation.id)
        },

        approveCertificate: (submissionId) => {
          const sub = get().submissions.find((s) => s.id === submissionId)
          const ch = sub && get().challenges.find((c) => c.id === sub.challengeId)
          const check = canIssueCertificate(sub, ch, me(), get().certificates)
          if (!check.ok || !sub || !ch) return fail(check.reason ?? 'Cannot issue certificate.')
          const reviewer = me()!
          const evaluation = [...get().evaluations].reverse().find((e) => e.submissionId === submissionId && e.decision === 'accepted')
          const id = nextCertificateId(get().certificates)
          const firstSentence = sub.explanation.split(/(?<=\.)\s/)[0] ?? sub.explanation
          set((s) => ({
            certificates: [
              ...s.certificates,
              {
                id,
                submissionId,
                engineerId: sub.engineerId,
                companyId: ch.companyId,
                challengeId: ch.id,
                challengeTitle: ch.title,
                summary: firstSentence.length > 240 ? `${firstSentence.slice(0, 237)}…` : firstSentence,
                technologies: ch.technologies,
                reviewerId: reviewer.id,
                reviewerName: reviewer.name,
                overallScore: evaluation ? rubricAverage(evaluation.scores) : 0,
                issuedAt: nowIso(),
                status: 'valid',
              },
            ],
          }))
          notify([engineerUserId(sub.engineerId)], { kind: 'certificate', title: 'Certificate issued', body: `${reviewer.name} approved certificate ${id} for “${ch.title}”.`, link: `/certificates/${id}` })
          return ok(id)
        },

        saveChallenge: (input, publish, existingId) => {
          const u = me()
          if (!u || u.role !== 'company' || !u.companyId) return fail('Switch to a company account to manage challenges.')
          const company = get().companies.find((c) => c.id === u.companyId)
          if (publish && company?.verification === 'suspended') return fail('Suspended companies cannot publish challenges.')
          if (!quizById(input.quizId)) return fail('Select a qualification quiz.')
          const reviewer = get().users.find((x) => x.companyId === u.companyId && x.role === 'reviewer')
          const at = nowIso()
          if (existingId) {
            const existing = get().challenges.find((c) => c.id === existingId)
            if (!existing || existing.companyId !== u.companyId) return fail('Challenge not found.')
            set((s) => ({
              challenges: s.challenges.map((c) => (c.id === existingId ? { ...c, ...input, status: publish ? 'published' : c.status === 'published' ? 'published' : 'draft', updatedAt: at } : c)),
            }))
            return ok(existingId)
          }
          const challenge: Challenge = {
            ...input,
            id: uid('ch'),
            companyId: u.companyId,
            status: publish ? 'published' : 'draft',
            baseApplicants: 0,
            reviewerName: reviewer?.name ?? u.name,
            reviewerTitle: reviewer?.title.split(' · ')[0] ?? u.title,
            createdAt: at,
            updatedAt: at,
          }
          set((s) => ({ challenges: [challenge, ...s.challenges] }))
          if (publish) {
            const matches = get().engineers.filter((e) => computeMatch(e, challenge).score >= 60).map((e) => e.userId)
            notify(matches, { kind: 'application', title: 'New challenge matches your profile', body: `${company?.name} published “${challenge.title}”.`, link: `/challenges/${challenge.id}` })
          }
          return ok(challenge.id)
        },

        setChallengeStatus: (challengeId, status) => {
          const u = me()
          const ch = get().challenges.find((c) => c.id === challengeId)
          if (!u || u.role !== 'company' || !ch || ch.companyId !== u.companyId) return fail('Only the owning company can change this challenge.')
          set((s) => ({ challenges: s.challenges.map((c) => (c.id === challengeId ? { ...c, status, updatedAt: nowIso() } : c)) }))
          return ok(challengeId)
        },

        addToPipeline: (engineerId, stage = 'shortlisted') => {
          const u = me()
          if (!u || (u.role !== 'recruiter' && u.role !== 'company') || !u.companyId) return fail('Switch to a recruiter account.')
          if (get().recruitment.some((r) => r.engineerId === engineerId && r.companyId === u.companyId)) return fail('Candidate is already in your pipeline.')
          const at = nowIso()
          const record: RecruitmentApplication = { id: uid('r'), engineerId, companyId: u.companyId, stage, notes: 'Added from talent pool.', history: [{ status: stage, at, by: u.name }], updatedAt: at }
          set((s) => ({ recruitment: [record, ...s.recruitment] }))
          const company = get().companies.find((c) => c.id === u.companyId)
          notify([engineerUserId(engineerId)], { kind: 'recruitment', title: `${STAGE_LABEL[stage]} by ${company?.name}`, body: `${company?.name} added you to their recruitment pipeline.`, link: '/recruitment' })
          return ok(record.id)
        },

        shortlistCandidate: (recruitmentId) => {
          const r = recruiterRecord(recruitmentId)
          if ('error' in r) return fail(r.error!)
          const check = canMoveStage(r.rec.stage, 'shortlisted')
          if (!check.ok) return fail(check.reason!)
          setStage(r.rec, 'shortlisted', r.u.name)
          const company = get().companies.find((c) => c.id === r.rec.companyId)
          notify([engineerUserId(r.rec.engineerId)], { kind: 'recruitment', title: `Shortlisted by ${company?.name}`, body: 'A recruiter shortlisted you based on your verified work.', link: '/recruitment' })
          return ok(recruitmentId)
        },

        inviteToInterview: (recruitmentId, input) => {
          const r = recruiterRecord(recruitmentId)
          if ('error' in r) return fail(r.error!)
          if (['hired', 'rejected'].includes(r.rec.stage)) return fail('This candidate is no longer active in the pipeline.')
          if (get().invitations.some((i) => i.recruitmentId === recruitmentId && i.status === 'pending')) return fail('An invitation is already pending for this candidate.')
          if (new Date(input.scheduledAt).getTime() < Date.now()) return fail('Choose a future interview date.')
          let rec = r.rec
          if (rec.stage === 'qualified' || rec.stage === 'challenge-completed') rec = setStage(rec, 'shortlisted', r.u.name, 'Shortlisted when inviting to interview')
          const invitation: InterviewInvitation = {
            id: uid('inv'),
            recruitmentId,
            engineerId: rec.engineerId,
            companyId: rec.companyId,
            vacancyId: rec.vacancyId,
            recruiterName: r.u.name,
            status: 'pending',
            createdAt: nowIso(),
            ...input,
          }
          set((s) => ({ invitations: [invitation, ...s.invitations] }))
          const company = get().companies.find((c) => c.id === rec.companyId)
          notify([engineerUserId(rec.engineerId)], { kind: 'interview', title: `Interview invitation from ${company?.name}`, body: input.message.slice(0, 120), link: '/recruitment' })
          return ok(invitation.id)
        },

        respondToInvitation: (invitationId, accept) => {
          const eng = myEngineer()
          const inv = get().invitations.find((i) => i.id === invitationId)
          if (!eng || !inv || inv.engineerId !== eng.id) return fail('Invitation not found for this account.')
          if (inv.status !== 'pending') return fail('You already responded to this invitation.')
          const at = nowIso()
          set((s) => ({ invitations: s.invitations.map((i) => (i.id === invitationId ? { ...i, status: accept ? 'accepted' : 'declined', respondedAt: at } : i)) }))
          const rec = get().recruitment.find((r) => r.id === inv.recruitmentId)
          if (rec && accept) setStage(rec, 'interview', eng.fullName, 'Invitation accepted')
          if (rec && !accept) set((s) => ({ recruitment: s.recruitment.map((r) => (r.id === rec.id ? { ...r, notes: [r.notes, 'Candidate declined interview invitation.'].filter(Boolean).join('\n'), updatedAt: at } : r)) }))
          notify(companyUserIds(inv.companyId, ['recruiter', 'company']), {
            kind: 'interview',
            title: accept ? 'Interview invitation accepted' : 'Interview invitation declined',
            body: `${eng.fullName} ${accept ? 'accepted' : 'declined'} the interview on ${new Date(inv.scheduledAt).toLocaleDateString('en-GB')}.`,
            link: '/recruiter/pipeline',
          })
          return ok(invitationId)
        },

        moveRecruitmentStage: (recruitmentId, stage, note) => {
          const r = recruiterRecord(recruitmentId)
          if ('error' in r) return fail(r.error!)
          const check = canMoveStage(r.rec.stage, stage)
          if (!check.ok) return fail(check.reason!)
          setStage(r.rec, stage, r.u.name, note)
          const company = get().companies.find((c) => c.id === r.rec.companyId)
          notify([engineerUserId(r.rec.engineerId)], { kind: 'recruitment', title: `Recruitment update: ${STAGE_LABEL[stage]}`, body: `${company?.name} updated your application status.`, link: '/recruitment' })
          return ok(recruitmentId)
        },

        markNotificationRead: (id) => set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) })),
        markAllNotificationsRead: () => {
          const id = get().currentUserId
          set((s) => ({ notifications: s.notifications.map((n) => (n.userId === id ? { ...n, read: true } : n)) }))
        },

        linkIntegration: (provider, url) => {
          const eng = myEngineer()
          if (!eng) return fail('Integrations are available for engineer accounts.')
          if (!isProviderUrl(provider, url)) return fail('That URL does not match the expected format for this provider.')
          const at = nowIso()
          const existing = get().integrations.find((i) => i.engineerId === eng.id && i.provider === provider)
          const handle = new URL(url).pathname.split('/').filter(Boolean).pop() ?? ''
          const metadata = [
            { label: 'Profile handle', value: handle.replace(/^@/, '') },
            { label: 'Data source', value: 'Sample metadata (no API call)' },
          ]
          if (existing) {
            set((s) => ({ integrations: s.integrations.map((i) => (i.id === existing.id ? { ...i, url, linked: true, linkedAt: at, metadata } : i)) }))
          } else {
            set((s) => ({ integrations: [...s.integrations, { id: uid('int'), engineerId: eng.id, provider, url, linked: true, linkedAt: at, metadata }] }))
          }
          const linkKey = provider === 'github' ? 'github' : provider
          set((s) => ({ engineers: s.engineers.map((e) => (e.id === eng.id ? { ...e, links: { ...e.links, [linkKey]: url } } : e)) }))
          return ok()
        },

        unlinkIntegration: (provider) => {
          const eng = myEngineer()
          if (!eng) return fail('Integrations are available for engineer accounts.')
          set((s) => ({ integrations: s.integrations.map((i) => (i.engineerId === eng.id && i.provider === provider ? { ...i, linked: false } : i)) }))
          return ok()
        },

        createReport: (input) => {
          const u = me()
          if (!u) return fail('Sign in to a demo account to report.')
          if (input.reason.trim().length < 3 || input.details.trim().length < 10) return fail('Please describe the issue in a few words.')
          const at = nowIso()
          const report: Report = { id: uid('rep'), ...input, reporterId: u.id, reporterName: u.name, status: 'open', createdAt: at, updatedAt: at }
          set((s) => ({ reports: [report, ...s.reports] }))
          notify(get().users.filter((x) => x.role === 'admin').map((x) => x.id), { kind: 'moderation', title: 'New report submitted', body: `${input.targetLabel}: ${input.reason}`, link: '/admin' })
          return ok(report.id)
        },

        updateReportStatus: (reportId, status, note) => {
          const u = me()
          if (!u || u.role !== 'admin') return fail('Only platform admins can moderate reports.')
          const report = get().reports.find((r) => r.id === reportId)
          if (!report) return fail('Report not found.')
          set((s) => ({ reports: s.reports.map((r) => (r.id === reportId ? { ...r, status, resolutionNote: note ?? r.resolutionNote, updatedAt: nowIso() } : r)) }))
          if (get().users.some((x) => x.id === report.reporterId)) {
            notify([report.reporterId], { kind: 'moderation', title: `Report ${status}`, body: `${report.targetLabel}${note ? ` — ${note}` : ''}`, link: '/notifications' })
          }
          return ok(reportId)
        },

        setCompanyVerification: (companyId, status) => {
          const u = me()
          if (!u || u.role !== 'admin') return fail('Only platform admins can change verification status.')
          set((s) => ({
            companies: s.companies.map((c) => (c.id === companyId ? { ...c, verification: status } : c)),
            reports: s.reports.map((r) =>
              r.type === 'company-verification' && r.targetId === companyId && (r.status === 'open' || r.status === 'investigating')
                ? { ...r, status: status === 'verified' ? 'resolved' : status === 'unverified' ? 'dismissed' : r.status, resolutionNote: `Company marked ${status} (demo)`, updatedAt: nowIso() }
                : r,
            ),
          }))
          notify(companyUserIds(companyId, ['company', 'recruiter', 'reviewer']), { kind: 'moderation', title: `Company verification: ${status}`, body: 'A platform admin updated your demo verification status.', link: '/company' })
          return ok(companyId)
        },
      }
    },
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => {
        const { users, engineers, companies, vacancies, challenges, applications, attempts, submissions, evaluations, certificates, recruitment, invitations, notifications, integrations, reports, saved, currentUserId, theme } = s
        return { users, engineers, companies, vacancies, challenges, applications, attempts, submissions, evaluations, certificates, recruitment, invitations, notifications, integrations, reports, saved, currentUserId, theme }
      },
      migrate: (persisted, version) => {
        if (version < STORAGE_VERSION) return initialData() as unknown as AppState
        return persisted as AppState
      },
    },
  ),
)
