// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { csrf, makeApp, signUp } from '../test-utils'
import { challengeIndicators, submissionIndicators, type ChallengeLike } from '../../../shared/challenge-risk'

type App = Awaited<ReturnType<typeof makeApp>>['app']
const report = (app: App, cookie: string, targetId = 'ch-9') =>
  app.inject({ method: 'POST', url: '/api/fraud/reports', headers: { ...csrf, cookie }, payload: { targetType: 'challenge', targetId, reason: 'Unpaid work', details: 'The scope is far beyond the stated effort cap.' } })

const base: ChallengeLike = {
  id: 'c1',
  companyId: 'co',
  title: 'Build an analytics dashboard',
  summary: 'React dashboard',
  description: 'Build it.',
  category: 'paid',
  compensation: { type: 'paid', amount: 300 },
  maxEffortHours: 8,
  estimatedHours: 6,
  recruitmentOpportunity: false,
}

describe('rule-based challenge indicators', () => {
  it('flags external payment requests, misleading offers and excessive unpaid workloads', () => {
    const c = challengeIndicators({ ...base, description: 'Pay a registration fee via Western Union. Guaranteed job for winners!', compensation: { type: 'unpaid', amount: 0 }, maxEffortHours: 20 })
    expect(c.map((i) => i.rule)).toEqual(expect.arrayContaining(['external-payment-request', 'misleading-opportunity', 'excessive-unpaid-workload']))
    expect(c.find((i) => i.rule === 'excessive-unpaid-workload')!.risk).toBe('high')
  })

  it('detects duplicate postings from the same company only', () => {
    const dupe = { ...base, id: 'c2' }
    const otherCo = { ...base, id: 'c3', companyId: 'other' }
    expect(challengeIndicators(base, [dupe, otherCo]).find((i) => i.rule === 'duplicate-challenge-posting')!.evidence.duplicates).toEqual(['c2'])
  })

  it('produces no false positives for an ordinary paid challenge', () => {
    expect(challengeIndicators(base, [])).toEqual([])
  })

  it('detects identical submissions and reused evidence', () => {
    const s = (id: string, engineerId: string, challengeId: string, prUrl: string, explanation = `Explanation for ${id} with plenty of detail to count.`) => ({ id, engineerId, challengeId, prUrl, figmaUrl: '', repoUrl: '', explanation })
    const hits = submissionIndicators([
      s('a', 'e1', 'c1', 'https://github.com/x/y/pull/1'),
      s('b', 'e2', 'c2', 'https://github.com/x/y/pull/1/'),
      s('c', 'e3', 'c1', 'https://github.com/x/y/pull/2', 'Copied explanation that is long enough to be compared for duplicates.'),
      s('d', 'e4', 'c1', 'https://github.com/x/y/pull/3', 'Copied explanation that is long enough to be compared for duplicates.'),
    ])
    expect(hits.map((h) => h.rule)).toEqual(expect.arrayContaining(['evidence-claimed-by-multiple-engineers', 'identical-submission-text']))
  })
})

describe('reporting, human review and appeals', () => {
  it('raises a repeated-complaints flag only for distinct reporters', async () => {
    const { app, db } = await makeApp()
    const a = await signUp(app, 'a@example.com')
    for (let i = 0; i < 3; i++) await report(app, a.cookie)
    expect((await db.query('select 1 from fraud_flags')).rows).toHaveLength(0)
    const b = await signUp(app, 'b@example.com')
    const c = await signUp(app, 'c@example.com')
    await report(app, b.cookie)
    await report(app, c.cookie)
    const { rows } = await db.query<{ rule: string; subject_type: string; status: string }>('select rule, subject_type, status from fraud_flags')
    expect(rows).toEqual([{ rule: 'repeated-complaints', subject_type: 'challenge', status: 'open' }])
  })

  it('requires an authenticated reporter and validates input', async () => {
    const { app } = await makeApp()
    expect((await app.inject({ method: 'POST', url: '/api/fraud/reports', headers: csrf, payload: {} })).statusCode).toBe(401)
    const a = await signUp(app, 'a@example.com')
    expect((await app.inject({ method: 'POST', url: '/api/fraud/reports', headers: { ...csrf, cookie: a.cookie }, payload: { targetType: 'challenge', targetId: 'x', reason: 'r', details: 'short' } })).statusCode).toBe(400)
  })

  it('lets only admins resolve flags, requires a note, and records the audit trail', async () => {
    const { app, db } = await makeApp()
    const reporters = await Promise.all(['a', 'b', 'c'].map((x) => signUp(app, `${x}@example.com`)))
    for (const r of reporters) await report(app, r.cookie)
    const flagId = (await db.query<{ id: string }>('select id from fraud_flags')).rows[0].id
    const patch = (cookie: string, body: object) => app.inject({ method: 'PATCH', url: `/api/admin/fraud/flags/${flagId}`, headers: { ...csrf, cookie }, payload: body })
    expect((await patch(reporters[0].cookie, { status: 'dismissed', note: 'not an admin trying' })).statusCode).toBe(403)
    const admin = await signUp(app, 'admin@skillbridge.test')
    expect((await patch(admin.cookie, { status: 'dismissed' })).statusCode).toBe(400)
    expect((await patch(admin.cookie, { status: 'dismissed', note: 'Effort cap matches the brief after review — false positive.' })).statusCode).toBe(200)
    const flag = (await app.inject({ url: '/api/admin/fraud/flags', headers: { cookie: admin.cookie } })).json().flags[0]
    expect(flag).toMatchObject({ status: 'dismissed', reviewer_name: 'Test User' })
    const audit = (await app.inject({ url: '/api/admin/audit', headers: { cookie: admin.cookie } })).json().entries.map((e: { action: string }) => e.action)
    expect(audit).toEqual(expect.arrayContaining(['fraud.report_created', 'fraud.flag_raised', 'fraud.flag_dismissed']))
    // A dismissed flag stays dismissed when the rule fires again.
    const d = await signUp(app, 'd@example.com')
    await report(app, d.cookie)
    expect((await db.query<{ status: string }>('select status from fraud_flags')).rows[0].status).toBe('dismissed')
  })

  it('lets the flagged user appeal, and flags never block the account', async () => {
    const { app, db } = await makeApp({ env: { GITHUB_CLIENT_ID: 'x', GITHUB_CLIENT_SECRET: 'y' } })
    const u = await signUp(app, 'u@example.com')
    await db.query("insert into fraud_flags (subject_type, subject_id, subject_user_id, rule, risk, reason) values ('user', $1, $2, 'author-mismatch', 'medium', 'test')", [u.user.id, u.user.id])
    const mine = (await app.inject({ url: '/api/fraud/my-flags', headers: { cookie: u.cookie } })).json().flags
    expect(mine).toHaveLength(1)
    const other = await signUp(app, 'o@example.com')
    expect((await app.inject({ method: 'POST', url: `/api/fraud/flags/${mine[0].id}/appeal`, headers: { ...csrf, cookie: other.cookie }, payload: { text: 'I want to appeal someone else’s flag here.' } })).statusCode).toBe(404)
    const appeal = await app.inject({ method: 'POST', url: `/api/fraud/flags/${mine[0].id}/appeal`, headers: { ...csrf, cookie: u.cookie }, payload: { text: 'This was a pair-programmed PR opened by my teammate.' } })
    expect(appeal.statusCode).toBe(200)
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: csrf, payload: { email: 'u@example.com', password: 'correct horse battery' } })
    expect(login.statusCode).toBe(200)
  })

  it('records challenge indicators server-side when asked', async () => {
    const { app, db } = await makeApp()
    const c = await signUp(app, 'co@example.com', 'company')
    const res = await app.inject({ method: 'POST', url: '/api/fraud/challenge-check', headers: { ...csrf, cookie: c.cookie }, payload: { challenge: { ...base, description: 'Send a deposit upfront to secure your slot.' }, siblings: [], record: true } })
    expect(res.json().indicators.map((i: { rule: string }) => i.rule)).toContain('external-payment-request')
    expect((await db.query<{ rule: string }>('select rule from fraud_flags')).rows[0].rule).toBe('external-payment-request')
  })
})
