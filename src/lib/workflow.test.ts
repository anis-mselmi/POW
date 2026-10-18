import { describe, expect, it } from 'vitest'
import { buildSeed } from '@/data/seed'
import { quizById } from '@/data/quizzes'
import { autoAdvance, canIssueCertificate, canMoveStage, canTransitionSubmission, getEngineerChallengeState, nextCertificateId } from './workflow'

const seed = buildSeed()
const challenge = (id: string) => seed.challenges.find((c) => c.id === id)!
const user = (id: string) => seed.users.find((u) => u.id === id)!
const NOW = new Date('2026-10-18T12:00:00Z')

describe('submission transitions', () => {
  it('follows Draft → Submitted → Under Review → decision', () => {
    expect(canTransitionSubmission('draft', 'submitted', 'engineer')).toBe(true)
    expect(canTransitionSubmission('submitted', 'under-review', 'reviewer')).toBe(true)
    expect(canTransitionSubmission('under-review', 'accepted', 'reviewer')).toBe(true)
    expect(canTransitionSubmission('under-review', 'revision-requested', 'reviewer')).toBe(true)
    expect(canTransitionSubmission('revision-requested', 'submitted', 'engineer')).toBe(true)
  })
  it('rejects illegal jumps and wrong roles', () => {
    expect(canTransitionSubmission('draft', 'accepted', 'reviewer')).toBe(false)
    expect(canTransitionSubmission('submitted', 'accepted', 'reviewer')).toBe(false)
    expect(canTransitionSubmission('under-review', 'accepted', 'engineer')).toBe(false)
    expect(canTransitionSubmission('accepted', 'rejected', 'reviewer')).toBe(false)
    expect(canTransitionSubmission('draft', 'submitted', 'recruiter')).toBe(false)
  })
})

describe('engineer challenge state / eligibility', () => {
  const data = { applications: seed.applications, attempts: seed.attempts, submissions: seed.submissions }
  it('marks an un-applied challenge as not-applied and allows applying', () => {
    const c = challenge('ch-java-routing')
    const s = getEngineerChallengeState(c, quizById(c.quizId)!, 'e-yasmine', data, NOW)
    expect(s.stage).toBe('not-applied')
    expect(s.canApply).toBe(true)
    expect(s.canEnterWorkspace).toBe(false)
  })
  it('requires a passed quiz before the workspace unlocks', () => {
    const c = challenge('ch-oss-i18n')
    const s = getEngineerChallengeState(c, quizById(c.quizId)!, 'e-yasmine', data, NOW)
    expect(s.stage).toBe('applied')
    expect(s.canTakeQuiz).toBe(true)
    expect(s.canEnterWorkspace).toBe(false)
  })
  it('unlocks workspace after passing', () => {
    const c = challenge('ch-ai-reco')
    const s = getEngineerChallengeState(c, quizById(c.quizId)!, 'e-yasmine', data, NOW)
    expect(s.passed).toBe(true)
    expect(s.canEnterWorkspace).toBe(true)
    expect(s.stage).toBe('in-progress')
  })
  it('keeps a failed-then-passed candidate eligible', () => {
    const c = challenge('ch-spring-api')
    const s = getEngineerChallengeState(c, quizById(c.quizId)!, 'e-omar', data, NOW)
    expect(s.attempts).toHaveLength(2)
    expect(s.passed).toBe(true)
  })
})

describe('certificate issuance rules', () => {
  const accepted = seed.submissions.find((s) => s.id === 's-3')!
  const underReview = seed.submissions.find((s) => s.id === 's-9')!
  const rafael = user('u-reviewer-rafael')
  it('refuses a submission that is not accepted', () => {
    expect(canIssueCertificate(underReview, challenge('ch-spring-api'), rafael, []).ok).toBe(false)
  })
  it('refuses non-reviewers and reviewers from other companies', () => {
    expect(canIssueCertificate(accepted, challenge('ch-spring-api'), user('u-recruiter-leila'), []).ok).toBe(false)
    expect(canIssueCertificate(accepted, challenge('ch-spring-api'), user('u-reviewer-claire'), []).ok).toBe(false)
  })
  it('refuses duplicates', () => {
    expect(canIssueCertificate(accepted, challenge('ch-spring-api'), rafael, seed.certificates).ok).toBe(false)
  })
  it('allows an authorised reviewer on an accepted contribution', () => {
    expect(canIssueCertificate(accepted, challenge('ch-spring-api'), rafael, []).ok).toBe(true)
  })
  it('generates sequential IDs', () => {
    expect(nextCertificateId(seed.certificates)).toBe('POW-2026-0422')
  })
})

describe('recruitment stage rules', () => {
  it('auto-advances only forward and never past challenge-completed', () => {
    expect(autoAdvance(undefined, 'qualified')).toBe('qualified')
    expect(autoAdvance('qualified', 'challenge-completed')).toBe('challenge-completed')
    expect(autoAdvance('interview', 'qualified')).toBe('interview')
    expect(autoAdvance('rejected', 'challenge-completed')).toBe('rejected')
  })
  it('never allows hiring without an offer', () => {
    expect(canMoveStage('qualified', 'hired').ok).toBe(false)
    expect(canMoveStage('interview', 'hired').ok).toBe(false)
    expect(canMoveStage('offer', 'hired').ok).toBe(true)
  })
  it('requires an interview before an offer', () => {
    expect(canMoveStage('shortlisted', 'offer').ok).toBe(false)
    expect(canMoveStage('interview', 'offer').ok).toBe(true)
  })
})
