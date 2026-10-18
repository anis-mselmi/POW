import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore, STORAGE_KEY } from './app-store'
import { quizById } from '@/data/quizzes'
import { sampleChallenge, toChallengeInput } from '@/pages/company/challenge-form'
import type { QuizAnswers } from '@/types'

const s = () => useAppStore.getState()
const as = (userId: string) => expect(s().login(userId).ok).toBe(true)
const correctAnswers = (quizId: string): QuizAnswers => Object.fromEntries(quizById(quizId)!.questions.map((q) => [q.id, q.correct]))
const wrongAnswers = (quizId: string): QuizAnswers => Object.fromEntries(quizById(quizId)!.questions.map((q) => [q.id, ['zz']]))
const SCORES = { correctness: 5, codeQuality: 4, problemSolving: 5, testing: 4, documentation: 4, communication: 5 }

beforeEach(() => {
  s().resetDemo()
  s().logout()
})

describe('critical end-to-end demo flow (store level)', () => {
  it('runs company → engineer → reviewer → recruiter → engineer with persisted state', () => {
    // 1–3. Company creates and publishes a hiring challenge
    as('u-company-nadia')
    const input = toChallengeInput(sampleChallenge('v-novagrid-frontend'))
    const created = s().saveChallenge(input, true)
    expect(created.ok).toBe(true)
    const challengeId = created.id!
    expect(s().challenges.find((c) => c.id === challengeId)?.status).toBe('published')

    // 4–6. Engineer finds and applies
    as('u-eng-yasmine')
    expect(s().challenges.filter((c) => c.status === 'published').map((c) => c.id)).toContain(challengeId)
    expect(s().applyToChallenge(challengeId, 'I build real-time React dashboards and care about accessibility.').ok).toBe(true)
    expect(s().applyToChallenge(challengeId, 'again').ok).toBe(false)

    // Workspace locked before the quiz
    expect(s().submitSolution(challengeId, { prUrl: 'https://github.com/a/b/pull/1', repoUrl: '', figmaUrl: '', explanation: 'x'.repeat(60), supportingLinks: [] }).ok).toBe(false)

    // 7–8. Quiz: one failure, then a pass
    const failed = s().submitQuizAttempt(challengeId, wrongAnswers(input.quizId), new Date().toISOString())
    expect(failed.ok).toBe(true)
    expect(s().attempts.find((a) => a.id === failed.id)?.passed).toBe(false)
    const passed = s().submitQuizAttempt(challengeId, correctAnswers(input.quizId), new Date().toISOString())
    expect(s().attempts.find((a) => a.id === passed.id)).toMatchObject({ passed: true, score: 100 })
    expect(s().applications.find((a) => a.challengeId === challengeId && a.engineerId === 'e-yasmine')?.status).toBe('qualified')
    expect(s().submitQuizAttempt(challengeId, correctAnswers(input.quizId), new Date().toISOString()).ok).toBe(false)

    // Recruitment record created as "qualified" — never hired automatically
    const rec0 = s().recruitment.find((r) => r.engineerId === 'e-yasmine' && r.companyId === 'c-novagrid')
    expect(rec0?.stage).toBe('qualified')

    // 9–10. Workspace + submission
    expect(s().toggleMilestone(challengeId, input.milestones[0]).ok).toBe(true)
    const sub = s().submitSolution(challengeId, {
      prUrl: 'https://github.com/skillbridge-demo/novagrid-alerts-panel/pull/3',
      repoUrl: '',
      figmaUrl: '',
      explanation: 'Subscribed to the feed with a reconnecting hook, grouped alerts with a memoised selector and virtualised the list.',
      supportingLinks: [],
    })
    expect(sub.ok).toBe(true)
    const submissionId = sub.id!
    expect(s().submissions.find((x) => x.id === submissionId)?.status).toBe('submitted')
    expect(s().notifications.some((n) => n.userId === 'u-reviewer-rafael' && n.link === `/reviewer/submissions/${submissionId}`)).toBe(true)

    // 11–14. Reviewer evaluates and accepts
    as('u-reviewer-claire')
    expect(s().evaluateSubmission(submissionId, { scores: SCORES, feedback: 'Not my company', decision: 'accepted', recommendInterview: false }).ok).toBe(false)
    as('u-reviewer-rafael')
    expect(s().approveCertificate(submissionId).ok).toBe(false)
    expect(s().startReview(submissionId).ok).toBe(true)
    expect(s().submissions.find((x) => x.id === submissionId)?.status).toBe('under-review')
    expect(s().evaluateSubmission(submissionId, { scores: SCORES, feedback: 'Clean architecture and solid tests.', decision: 'accepted', recommendInterview: true }).ok).toBe(true)
    expect(s().submissions.find((x) => x.id === submissionId)?.status).toBe('accepted')
    expect(s().applications.find((a) => a.challengeId === challengeId && a.engineerId === 'e-yasmine')?.status).toBe('completed')

    // 15. Certificate approval (only once)
    const cert = s().approveCertificate(submissionId)
    expect(cert.ok).toBe(true)
    expect(cert.id).toMatch(/^SB-2026-\d{4}$/)
    expect(s().approveCertificate(submissionId).ok).toBe(false)

    // 16–18. Engineer sees the certificate; record is verifiable by ID
    as('u-eng-yasmine')
    const certificate = s().certificates.find((c) => c.id === cert.id)
    expect(certificate).toMatchObject({ engineerId: 'e-yasmine', companyId: 'c-novagrid', challengeId, reviewerName: 'Rafael Costa', status: 'valid' })
    expect(s().notifications.some((n) => n.userId === 'u-eng-yasmine' && n.kind === 'certificate' && n.link === `/certificates/${cert.id}`)).toBe(true)

    // 19–21. Recruiter shortlists and invites
    as('u-recruiter-leila')
    const rec = s().recruitment.find((r) => r.engineerId === 'e-yasmine' && r.companyId === 'c-novagrid')!
    expect(rec.stage).toBe('challenge-completed')
    expect(rec.notes).toMatch(/recommends an interview/)
    expect(s().moveRecruitmentStage(rec.id, 'hired').ok).toBe(false)
    expect(s().shortlistCandidate(rec.id).ok).toBe(true)
    const inv = s().inviteToInterview(rec.id, { scheduledAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), format: 'video', message: 'We would love to talk about the Frontend role.' })
    expect(inv.ok).toBe(true)
    expect(s().inviteToInterview(rec.id, { scheduledAt: new Date(Date.now() + 86_400_000).toISOString(), format: 'video', message: 'duplicate' }).ok).toBe(false)

    // 22–24. Engineer accepts; status updates to Interview
    as('u-eng-yasmine')
    expect(s().respondToInvitation(inv.id!, true).ok).toBe(true)
    expect(s().invitations.find((i) => i.id === inv.id)?.status).toBe('accepted')
    expect(s().recruitment.find((r) => r.id === rec.id)?.stage).toBe('interview')
    expect(s().respondToInvitation(inv.id!, false).ok).toBe(false)

    // Persistence: everything is in localStorage and survives rehydration
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    expect(raw.version).toBe(1)
    expect(raw.state.certificates.some((c: { id: string }) => c.id === cert.id)).toBe(true)
    expect(raw.state.currentUserId).toBe('u-eng-yasmine')
    const snapshot = localStorage.getItem(STORAGE_KEY)!
    useAppStore.setState({ certificates: [], recruitment: [] })
    expect(s().certificates).toHaveLength(0)
    localStorage.setItem(STORAGE_KEY, snapshot)
    useAppStore.persist.rehydrate()
    expect(s().certificates.some((c) => c.id === cert.id)).toBe(true)
    expect(s().recruitment.find((r) => r.id === rec.id)?.stage).toBe('interview')
  })
})

describe('store guards', () => {
  it('only lets the owning company publish/archive', () => {
    as('u-company-thomas')
    expect(s().setChallengeStatus('ch-spring-api', 'archived').ok).toBe(false)
    as('u-company-nadia')
    expect(s().setChallengeStatus('ch-spring-api', 'archived').ok).toBe(true)
    expect(s().challenges.find((c) => c.id === 'ch-spring-api')?.status).toBe('archived')
  })
  it('saves drafts that stay out of the marketplace', () => {
    as('u-company-nadia')
    const res = s().saveChallenge(toChallengeInput(sampleChallenge()), false)
    expect(s().challenges.find((c) => c.id === res.id)?.status).toBe('draft')
  })
  it('handles revision requests and resubmission', () => {
    as('u-reviewer-rafael')
    expect(s().evaluateSubmission('s-8', { scores: SCORES, feedback: 'Please add tests for refresh races.', decision: 'revision-requested', recommendInterview: false }).ok).toBe(true)
    expect(s().submissions.find((x) => x.id === 's-8')?.status).toBe('revision-requested')
    as('u-eng-mei')
    const sub = s().submissions.find((x) => x.id === 's-8')!
    expect(s().submitSolution('ch-react-auth', { ...sub, supportingLinks: [] }).ok).toBe(true)
    expect(s().submissions.find((x) => x.id === 's-8')?.status).toBe('submitted')
  })
  it('lets admins moderate reports and verify companies', () => {
    as('u-eng-yasmine')
    expect(s().updateReportStatus('rep-1', 'resolved').ok).toBe(false)
    expect(s().createReport({ type: 'challenge', targetId: 'ch-docker-debug', targetLabel: 'Docker', reason: 'Scope', details: 'Too much work for the stated effort.' }).ok).toBe(true)
    as('u-admin-alex')
    expect(s().setCompanyVerification('c-orbitly', 'verified').ok).toBe(true)
    expect(s().companies.find((c) => c.id === 'c-orbitly')?.verification).toBe('verified')
    expect(s().reports.find((r) => r.id === 'rep-4')?.status).toBe('resolved')
  })
  it('tracks read/unread notifications per user', () => {
    as('u-eng-yasmine')
    const mine = () => s().notifications.filter((n) => n.userId === 'u-eng-yasmine')
    expect(mine().some((n) => !n.read)).toBe(true)
    s().markAllNotificationsRead()
    expect(mine().every((n) => n.read)).toBe(true)
    expect(s().notifications.some((n) => n.userId !== 'u-eng-yasmine' && !n.read)).toBe(true)
  })
  it('validates integration URLs without claiming ownership', () => {
    as('u-eng-yasmine')
    expect(s().linkIntegration('figma', 'https://example.com').ok).toBe(false)
    expect(s().linkIntegration('gitlab', 'https://gitlab.com/yasmine-demo').ok).toBe(true)
    expect(s().engineers.find((e) => e.id === 'e-yasmine')?.links.gitlab).toBe('https://gitlab.com/yasmine-demo')
  })
  it('registers new demo accounts and queues company verification', () => {
    expect(s().register({ name: 'New Founder', email: 'founder@newco.example', role: 'company', companyName: 'NewCo Robotics' }).ok).toBe(true)
    const company = s().companies.find((c) => c.name === 'NewCo Robotics')
    expect(company?.verification).toBe('pending')
    expect(s().reports.some((r) => r.type === 'company-verification' && r.targetId === company?.id)).toBe(true)
    expect(s().register({ name: 'Dup', email: 'founder@newco.example', role: 'engineer' }).ok).toBe(false)
  })
})
