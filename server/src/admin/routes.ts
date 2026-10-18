import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Ctx } from '../context.js'
import { requireRole, requireUser } from '../auth/sessions.js'
import { audit } from '../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../lib/http.js'
import { challengeIndicators, type ChallengeLike } from '../../../shared/challenge-risk.js'
import { checkRepeatedComplaints, raiseFlag } from '../fraud/service.js'
import type { Check } from '../verification/company-checks.js'

const decisionSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED', 'MORE_INFORMATION_REQUIRED']),
  note: z.string().trim().max(2000).default(''),
  acknowledgeFailedChecks: z.boolean().default(false),
})

const challengeCheckSchema = z.object({
  id: z.string().max(80),
  companyId: z.string().max(80),
  title: z.string().max(200),
  summary: z.string().max(400),
  description: z.string().max(6000),
  category: z.enum(['hiring', 'paid', 'open-source']),
  compensation: z.object({ type: z.enum(['paid', 'unpaid', 'bounty']), amount: z.number().min(0).max(1_000_000) }),
  maxEffortHours: z.number().min(0).max(1000),
  estimatedHours: z.number().min(0).max(1000),
  recruitmentOpportunity: z.boolean(),
  vacancyId: z.string().max(80).optional(),
})

export async function adminRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/admin/verification/queue', async (req) => {
    await requireRole(ctx, req, ['admin'])
    const { rows } = await ctx.db.query(
      `select c.id, c.legal_name, c.country, c.website, c.status, c.updated_at, u.email as owner_email,
              r.id as request_id, r.created_at as submitted_at, r.checks
       from companies c join users u on u.id = c.owner_user_id
       left join lateral (select * from company_verification_requests where company_id = c.id order by created_at desc limit 1) r on true
       order by case c.status when 'PENDING_REVIEW' then 0 when 'MORE_INFORMATION_REQUIRED' then 1 else 2 end, c.updated_at desc`,
    )
    return { companies: rows }
  })

  app.get('/api/admin/verification/:companyId', async (req) => {
    await requireRole(ctx, req, ['admin'])
    const { companyId } = z.object({ companyId: z.string().uuid() }).parse(req.params)
    const company = await ctx.db.query('select c.*, u.email as owner_email, u.name as owner_name from companies c join users u on u.id = c.owner_user_id where c.id = $1', [companyId])
    if (!company.rows[0]) throw notFound()
    const [requests, evidence, flags, history] = await Promise.all([
      ctx.db.query('select r.*, a.name as reviewer_name from company_verification_requests r left join users a on a.id = r.reviewed_by where company_id = $1 order by created_at desc', [companyId]),
      ctx.db.query('select id, request_id, kind, file_name, mime, size_bytes, sha256, created_at from company_verification_evidence where company_id = $1 order by created_at', [companyId]),
      ctx.db.query("select * from fraud_flags where subject_type = 'company' and subject_id = $1 order by created_at desc", [companyId]),
      ctx.db.query("select l.*, u.name as actor_name from audit_logs l left join users u on u.id = l.actor_user_id where subject_type = 'company' and subject_id = $1 order by created_at desc limit 50", [companyId]),
    ])
    return { company: company.rows[0], requests: requests.rows, evidence: evidence.rows, flags: flags.rows, history: history.rows }
  })

  app.post('/api/admin/verification/requests/:requestId/decision', async (req) => {
    const admin = await requireRole(ctx, req, ['admin'])
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params)
    const parsed = decisionSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const { decision, note, acknowledgeFailedChecks } = parsed.data
    const { rows } = await ctx.db.query<{ id: string; company_id: string; status: string; checks: Check[]; owner_user_id: string }>(
      'select r.id, r.company_id, r.status, r.checks, c.owner_user_id from company_verification_requests r join companies c on c.id = r.company_id where r.id = $1',
      [requestId],
    )
    const r = rows[0]
    if (!r) throw notFound()
    if (r.owner_user_id === admin.id) throw forbidden('Administrators cannot review their own company')
    if (r.status !== 'PENDING_REVIEW') throw conflict(`Request already decided (${r.status})`, 'already_decided')
    if (decision !== 'VERIFIED' && note.length < 10) throw badRequest('Explain the decision to the company (10+ characters)')
    if (decision === 'VERIFIED') {
      const docs = await ctx.db.query<{ n: number }>('select count(*)::int as n from company_verification_evidence where request_id = $1', [requestId])
      if (docs.rows[0].n === 0) throw badRequest('Cannot verify without supporting documents', 'documents_required')
      const failed = r.checks.filter((c) => c.status === 'fail')
      if (failed.length && (!acknowledgeFailedChecks || note.length < 10)) {
        throw badRequest(`Failed checks must be acknowledged with a written justification: ${failed.map((c) => c.label).join(', ')}`, 'failed_checks')
      }
    }
    await ctx.db.query('update company_verification_requests set status = $2, admin_note = $3, reviewed_by = $4, reviewed_at = now() where id = $1', [requestId, decision, note || null, admin.id])
    await ctx.db.query(
      `update companies set status = $2, verified_at = case when $2 = 'VERIFIED' then now() else null end,
         verified_by = case when $2 = 'VERIFIED' then $3::uuid else null end, updated_at = now() where id = $1`,
      [r.company_id, decision, admin.id],
    )
    await ctx.db.query('insert into admin_reviews (admin_user_id, subject_type, subject_id, decision, note) values ($1, $2, $3, $4, $5)', [admin.id, 'company_verification', requestId, decision, note || null])
    await audit(ctx.db, { actorUserId: admin.id, action: `company.verification_${decision.toLowerCase()}`, subjectType: 'company', subjectId: r.company_id, details: { requestId, note, acknowledgedFailedChecks: acknowledgeFailedChecks } })
    return { ok: true }
  })

  app.get('/api/admin/fraud/flags', async (req) => {
    await requireRole(ctx, req, ['admin'])
    const { status } = z.object({ status: z.enum(['open', 'investigating', 'confirmed', 'dismissed', 'all']).default('all') }).parse(req.query)
    const { rows } = await ctx.db.query(
      `select f.*, u.email as subject_email, r.name as reviewer_name from fraud_flags f
       left join users u on u.id = f.subject_user_id left join users r on r.id = f.reviewed_by
       where ($1 = 'all' or f.status = $1)
       order by case f.status when 'open' then 0 when 'investigating' then 1 else 2 end, case f.risk when 'high' then 0 when 'medium' then 1 else 2 end, f.created_at desc limit 200`,
      [status],
    )
    return { flags: rows }
  })

  app.patch('/api/admin/fraud/flags/:id', async (req) => {
    const admin = await requireRole(ctx, req, ['admin'])
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ status: z.enum(['investigating', 'confirmed', 'dismissed', 'open']), note: z.string().trim().max(2000).default('') }).safeParse(req.body)
    if (!body.success) throw badRequest(body.error.issues[0].message)
    if ((body.data.status === 'confirmed' || body.data.status === 'dismissed') && body.data.note.length < 10) throw badRequest('Record the reason for this resolution (10+ characters)')
    const { rows } = await ctx.db.query<{ id: string }>('update fraud_flags set status = $2, resolution_note = $3, reviewed_by = $4, reviewed_at = now() where id = $1 returning id', [id, body.data.status, body.data.note || null, admin.id])
    if (!rows.length) throw notFound()
    await ctx.db.query('insert into admin_reviews (admin_user_id, subject_type, subject_id, decision, note) values ($1, $2, $3, $4, $5)', [admin.id, 'fraud_flag', id, body.data.status, body.data.note || null])
    await audit(ctx.db, { actorUserId: admin.id, action: `fraud.flag_${body.data.status}`, subjectType: 'fraud_flag', subjectId: id, details: { note: body.data.note } })
    return { ok: true }
  })

  app.get('/api/admin/fraud/reports', async (req) => {
    await requireRole(ctx, req, ['admin'])
    const { rows } = await ctx.db.query('select r.*, u.email as reporter_email from fraud_reports r join users u on u.id = r.reporter_user_id order by r.created_at desc limit 200')
    return { reports: rows }
  })

  app.patch('/api/admin/fraud/reports/:id', async (req) => {
    const admin = await requireRole(ctx, req, ['admin'])
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ status: z.enum(['investigating', 'resolved', 'dismissed']), note: z.string().trim().max(2000).default('') }).safeParse(req.body)
    if (!body.success) throw badRequest(body.error.issues[0].message)
    const { rows } = await ctx.db.query<{ id: string }>('update fraud_reports set status = $2, resolution_note = $3 where id = $1 returning id', [id, body.data.status, body.data.note || null])
    if (!rows.length) throw notFound()
    await audit(ctx.db, { actorUserId: admin.id, action: `fraud.report_${body.data.status}`, subjectType: 'fraud_report', subjectId: id, details: { note: body.data.note } })
    return { ok: true }
  })

  app.get('/api/admin/audit', async (req) => {
    await requireRole(ctx, req, ['admin'])
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(req.query)
    const { rows } = await ctx.db.query('select l.*, u.name as actor_name, u.email as actor_email from audit_logs l left join users u on u.id = l.actor_user_id order by l.created_at desc limit $1', [limit])
    return { entries: rows }
  })

  // ── User-facing trust & safety ──────────────────────────────────────────────

  app.post('/api/fraud/reports', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const user = await requireUser(ctx, req)
    const body = z
      .object({
        targetType: z.enum(['user', 'company', 'challenge', 'submission']),
        targetId: z.string().trim().min(1).max(120),
        reason: z.string().trim().min(3).max(120),
        details: z.string().trim().min(10).max(2000),
      })
      .safeParse(req.body)
    if (!body.success) throw badRequest(body.error.issues[0].message, 'validation')
    const { rows } = await ctx.db.query<{ id: string }>(
      'insert into fraud_reports (reporter_user_id, target_type, target_id, reason, details) values ($1,$2,$3,$4,$5) returning id',
      [user.id, body.data.targetType, body.data.targetId, body.data.reason, body.data.details],
    )
    await audit(ctx.db, { actorUserId: user.id, action: 'fraud.report_created', subjectType: body.data.targetType, subjectId: body.data.targetId, details: { reportId: rows[0].id, reason: body.data.reason } })
    await checkRepeatedComplaints(ctx, body.data.targetType, body.data.targetId)
    return { id: rows[0].id }
  })

  app.get('/api/fraud/my-flags', async (req) => {
    const user = await requireUser(ctx, req)
    const { rows } = await ctx.db.query('select id, rule, risk, reason, status, appeal_text, appealed_at, resolution_note, created_at from fraud_flags where subject_user_id = $1 order by created_at desc', [user.id])
    return { flags: rows }
  })

  app.post('/api/fraud/flags/:id/appeal', async (req) => {
    const user = await requireUser(ctx, req)
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const body = z.object({ text: z.string().trim().min(20).max(2000) }).safeParse(req.body)
    if (!body.success) throw badRequest('Explain the context in at least 20 characters')
    const { rows } = await ctx.db.query<{ id: string }>(
      "update fraud_flags set appeal_text = $3, appealed_at = now(), status = case when status = 'confirmed' then 'investigating' else status end where id = $1 and subject_user_id = $2 returning id",
      [id, user.id, body.data.text],
    )
    if (!rows.length) throw notFound('Flag not found for your account')
    await audit(ctx.db, { actorUserId: user.id, action: 'fraud.flag_appealed', subjectType: 'fraud_flag', subjectId: id })
    return { ok: true }
  })

  app.post('/api/fraud/challenge-check', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const user = await requireUser(ctx, req)
    const body = z.object({ challenge: challengeCheckSchema, siblings: z.array(challengeCheckSchema).max(100).default([]), record: z.boolean().default(false) }).safeParse(req.body)
    if (!body.success) throw badRequest(body.error.issues[0].message, 'validation')
    const indicators = challengeIndicators(body.data.challenge as ChallengeLike, body.data.siblings as ChallengeLike[])
    if (body.data.record) {
      for (const i of indicators.filter((x) => x.risk !== 'low')) {
        await raiseFlag(ctx, { subjectType: 'challenge', subjectId: body.data.challenge.id, subjectUserId: user.id, rule: i.rule, risk: i.risk, reason: i.reason, evidence: i.evidence })
      }
    }
    return { indicators }
  })
}
