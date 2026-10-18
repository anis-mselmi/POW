// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { csrf, fakeDns, makeApp, multipart, signUp } from '../test-utils'
import { normalizeName, nameSimilarity, websiteDomain } from './company-checks'
import { sniffMime, safeFileName } from './uploads'

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 32)])
const dns = fakeDns({ 'acme-robotics.tn': ['mx.acme-robotics.tn'], 'acme-robotics.com': ['mx.acme-robotics.com'] }, { 'acme-robotics.tn': ['203.0.113.10'], 'www.acme-robotics.tn': ['203.0.113.10'], 'acme-robotics.com': ['203.0.113.11'] })

const profile = (over: object = {}) => ({
  legalName: 'Acme Robotics SARL',
  country: 'TN',
  registrationNumber: '1234567A',
  website: 'https://acme-robotics.tn',
  emailDomain: 'acme-robotics.tn',
  address: '12 Rue du Lac, Tunis 1053',
  representativeName: 'Sami Ben Salah',
  representativeRole: 'CEO',
  ...over,
})

type App = Awaited<ReturnType<typeof makeApp>>['app']

async function companyWithDocs(app: App, email: string, over: object = {}) {
  const c = await signUp(app, email, 'company', 'Company Owner')
  const save = await app.inject({ method: 'PUT', url: '/api/company/profile', headers: { ...csrf, cookie: c.cookie }, payload: profile(over) })
  expect(save.statusCode).toBe(200)
  const mp = multipart({ kind: 'business-registration' }, { name: 'rne.pdf', content: PDF, type: 'application/pdf' })
  const up = await app.inject({ method: 'POST', url: '/api/company/evidence', headers: { ...csrf, cookie: c.cookie, ...mp.headers }, payload: mp.payload })
  expect(up.statusCode).toBe(200)
  return { ...c, evidenceId: up.json().id as string }
}

const submit = (app: App, cookie: string) => app.inject({ method: 'POST', url: '/api/company/verification/submit', headers: { ...csrf, cookie }, payload: {} })

describe('company verification workflow', () => {
  it('runs automated checks and moves UNVERIFIED → PENDING_REVIEW', async () => {
    const { app } = await makeApp({ dns })
    const c = await companyWithDocs(app, 'ceo@acme-robotics.tn')
    const res = await submit(app, c.cookie)
    expect(res.statusCode).toBe(200)
    const checks = Object.fromEntries((res.json().checks as { key: string; status: string }[]).map((x) => [x.key, x.status]))
    expect(checks).toMatchObject({ website_format: 'pass', domain_consistency: 'pass', representative_email: 'pass', email_reputation: 'pass', email_mx: 'pass', website_dns: 'pass', duplicates: 'pass', documents: 'pass', business_registry: 'not-performed' })
    const state = (await app.inject({ url: '/api/company/verification', headers: { cookie: c.cookie } })).json()
    expect(state.company.status).toBe('PENDING_REVIEW')
    expect((await app.inject({ method: 'PUT', url: '/api/company/profile', headers: { ...csrf, cookie: c.cookie }, payload: profile({ legalName: 'Changed' }) })).statusCode).toBe(409)
  })

  it('requires documents before submission', async () => {
    const { app } = await makeApp({ dns })
    const c = await signUp(app, 'ceo@acme-robotics.tn', 'company')
    await app.inject({ method: 'PUT', url: '/api/company/profile', headers: { ...csrf, cookie: c.cookie }, payload: profile() })
    const res = await submit(app, c.cookie)
    expect(res.json().error).toBe('documents_required')
  })

  it('validates uploaded documents by content, not by name or declared type', async () => {
    const { app } = await makeApp({ dns })
    const c = await signUp(app, 'ceo@acme-robotics.tn', 'company')
    await app.inject({ method: 'PUT', url: '/api/company/profile', headers: { ...csrf, cookie: c.cookie }, payload: profile() })
    const html = multipart({ kind: 'other' }, { name: 'evil.pdf', content: Buffer.from('<html><script>alert(1)</script>'), type: 'application/pdf' })
    const res = await app.inject({ method: 'POST', url: '/api/company/evidence', headers: { ...csrf, cookie: c.cookie, ...html.headers }, payload: html.payload })
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toBe('invalid_file_type')
    expect(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
    expect(safeFileName('../../etc/passwd')).toBe('passwd')
  })

  it('flags disposable email domains, domain mismatches and duplicate registrations', async () => {
    const { app, db } = await makeApp({ dns })
    const first = await companyWithDocs(app, 'ceo@acme-robotics.tn')
    await submit(app, first.cookie)
    const dupe = await companyWithDocs(app, 'someone@mailinator.com', { legalName: 'ACME Robotics', emailDomain: 'mailinator.com' })
    const checks = Object.fromEntries(((await submit(app, dupe.cookie)).json().checks as { key: string; status: string }[]).map((x) => [x.key, x.status]))
    expect(checks).toMatchObject({ duplicates: 'fail', email_reputation: 'fail', domain_consistency: 'fail' })
    const rules = (await db.query<{ rule: string }>("select rule from fraud_flags where subject_type = 'company'")).rows.map((r) => r.rule)
    expect(rules).toEqual(expect.arrayContaining(['duplicate-company-registration', 'suspicious-email-domain', 'inconsistent-business-information']))
  })

  it('only administrators can decide, and approval with failed checks requires a justification', async () => {
    const { app, db } = await makeApp({ dns })
    const c = await companyWithDocs(app, 'ceo@acme-robotics.tn', { website: 'https://acme-robotics.com' })
    const requestId = (await submit(app, c.cookie)).json().requestId as string
    const decide = (cookie: string, body: object) => app.inject({ method: 'POST', url: `/api/admin/verification/requests/${requestId}/decision`, headers: { ...csrf, cookie }, payload: body })

    expect((await decide(c.cookie, { decision: 'VERIFIED' })).statusCode).toBe(403)
    const eng = await signUp(app, 'eng@example.com')
    expect((await decide(eng.cookie, { decision: 'VERIFIED' })).statusCode).toBe(403)
    expect((await app.inject({ url: '/api/admin/verification/queue', headers: { cookie: eng.cookie } })).statusCode).toBe(403)

    const admin = await signUp(app, 'admin@skillbridge.test')
    expect((await decide(admin.cookie, { decision: 'VERIFIED' })).json().error).toBe('failed_checks')
    expect((await decide(admin.cookie, { decision: 'REJECTED', note: 'no' })).statusCode).toBe(400)
    const ok = await decide(admin.cookie, { decision: 'VERIFIED', note: 'Registry extract checked manually; .com domain is the parent brand.', acknowledgeFailedChecks: true })
    expect(ok.statusCode).toBe(200)
    const company = (await app.inject({ url: '/api/company/verification', headers: { cookie: c.cookie } })).json().company
    expect(company.status).toBe('VERIFIED')
    expect((await decide(admin.cookie, { decision: 'REJECTED', note: 'second decision attempt' })).json().error).toBe('already_decided')
    const actions = (await db.query<{ action: string }>('select action from audit_logs')).rows.map((r) => r.action)
    expect(actions).toEqual(expect.arrayContaining(['company.created', 'company.evidence_uploaded', 'company.verification_submitted', 'company.verification_verified']))
  })

  it('supports MORE_INFORMATION_REQUIRED → resubmission → REJECTED with history', async () => {
    const { app } = await makeApp({ dns })
    const c = await companyWithDocs(app, 'ceo@acme-robotics.tn')
    const admin = await signUp(app, 'admin@skillbridge.test')
    const r1 = (await submit(app, c.cookie)).json().requestId
    await app.inject({ method: 'POST', url: `/api/admin/verification/requests/${r1}/decision`, headers: { ...csrf, cookie: admin.cookie }, payload: { decision: 'MORE_INFORMATION_REQUIRED', note: 'Please upload the tax certificate.' } })
    expect((await app.inject({ method: 'PUT', url: '/api/company/profile', headers: { ...csrf, cookie: c.cookie }, payload: profile({ address: '14 Rue du Lac, Tunis' }) })).statusCode).toBe(200)
    const r2 = (await submit(app, c.cookie)).json().requestId
    await app.inject({ method: 'POST', url: `/api/admin/verification/requests/${r2}/decision`, headers: { ...csrf, cookie: admin.cookie }, payload: { decision: 'REJECTED', note: 'Registration number does not match the registry.' } })
    const state = (await app.inject({ url: '/api/company/verification', headers: { cookie: c.cookie } })).json()
    expect(state.company.status).toBe('REJECTED')
    expect(state.requests.map((r: { status: string }) => r.status)).toEqual(['REJECTED', 'MORE_INFORMATION_REQUIRED'])
  })

  it('restricts verification documents to the owner and administrators', async () => {
    const { app } = await makeApp({ dns })
    const c = await companyWithDocs(app, 'ceo@acme-robotics.tn')
    const other = await signUp(app, 'other@example.com', 'company')
    const admin = await signUp(app, 'admin@skillbridge.test')
    expect((await app.inject({ url: `/api/evidence/${c.evidenceId}/download` })).statusCode).toBe(401)
    expect((await app.inject({ url: `/api/evidence/${c.evidenceId}/download`, headers: { cookie: other.cookie } })).statusCode).toBe(403)
    const own = await app.inject({ url: `/api/evidence/${c.evidenceId}/download`, headers: { cookie: c.cookie } })
    expect(own.statusCode).toBe(200)
    expect(own.headers['content-disposition']).toContain('attachment')
    expect(own.headers['x-content-type-options']).toBe('nosniff')
    expect((await app.inject({ url: `/api/evidence/${c.evidenceId}/download`, headers: { cookie: admin.cookie } })).statusCode).toBe(200)
  })

  it('normalises names and detects look-alikes', () => {
    expect(normalizeName('Acme Robotics SARL')).toBe('acme robotics')
    expect(nameSimilarity('novagrid systems', 'novagr1d systems')).toBeGreaterThan(0.85)
    expect(websiteDomain('https://www.shop.acme.co.uk/x')).toBe('acme.co.uk')
    expect(websiteDomain('http://127.0.0.1')).toBeNull()
  })
})
