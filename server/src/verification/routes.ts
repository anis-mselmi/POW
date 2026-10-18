import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Ctx } from '../context.js'
import { requireRole, requireUser } from '../auth/sessions.js'
import { audit } from '../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../lib/http.js'
import { raiseFlag } from '../fraud/service.js'
import { verifyGithubPr } from './github-pr.js'
import { verifyFigmaFile } from './figma-file.js'
import { normalizeName, runCompanyChecks, websiteDomain, type CompanyRow } from './company-checks.js'
import { readPrivateFile, safeFileName, sniffMime, storePrivateFile } from './uploads.js'

const evidenceSchema = z.object({
  url: z.string().trim().url().max(500),
  expectedRepoUrl: z.string().trim().url().max(300).optional(),
  challengeRef: z.string().max(80).optional(),
  submissionRef: z.string().max(80).optional(),
})

const companySchema = z.object({
  legalName: z.string().trim().min(2).max(160),
  country: z.string().trim().length(2).toUpperCase(),
  registrationNumber: z.string().trim().max(60).optional().transform((v) => v || null),
  website: z.string().trim().url().max(200),
  emailDomain: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .refine((v) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v), 'Enter a domain like company.com'),
  address: z.string().trim().min(5).max(300),
  representativeName: z.string().trim().min(2).max(120),
  representativeRole: z.string().trim().min(2).max(80),
})

const EDITABLE = ['UNVERIFIED', 'MORE_INFORMATION_REQUIRED', 'REJECTED']
const storage = (ctx: Ctx) => ({ driver: ctx.config.UPLOAD_STORAGE, dir: ctx.config.UPLOAD_DIR, db: ctx.db })
const EVIDENCE_KINDS = ['business-registration', 'tax-certificate', 'proof-of-address', 'representative-authorization', 'other'] as const

async function myCompany(ctx: Ctx, userId: string) {
  const { rows } = await ctx.db.query<CompanyRow & { verified_at: string | null; created_at: string; updated_at: string }>('select * from companies where owner_user_id = $1', [userId])
  return rows[0] ?? null
}

export async function verificationRoutes(app: FastifyInstance, ctx: Ctx) {
  const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }

  app.post('/api/verification/github-pr', limited, async (req) => {
    const user = await requireUser(ctx, req)
    const parsed = evidenceSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const result = await verifyGithubPr(ctx, user.id, parsed.data)
    await audit(ctx.db, { actorUserId: user.id, action: 'evidence.github_pr_checked', subjectType: 'github_contribution', subjectId: result.id, details: { authorship: result.authorship, accessible: result.accessible } })
    return result
  })

  app.post('/api/verification/figma-file', limited, async (req) => {
    const user = await requireUser(ctx, req)
    const parsed = evidenceSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const result = await verifyFigmaFile(ctx, user.id, parsed.data)
    await audit(ctx.db, { actorUserId: user.id, action: 'evidence.figma_checked', subjectType: 'figma_evidence', subjectId: result.id, details: { authorship: result.authorship } })
    return result
  })

  app.get('/api/company/verification', async (req) => {
    const user = await requireRole(ctx, req, ['company'])
    const company = await myCompany(ctx, user.id)
    if (!company) return { company: null, requests: [], evidence: [] }
    const requests = await ctx.db.query('select id, status, checks, admin_note, reviewed_at, created_at from company_verification_requests where company_id = $1 order by created_at desc', [company.id])
    const evidence = await ctx.db.query('select id, kind, file_name, mime, size_bytes, sha256, created_at from company_verification_evidence where company_id = $1 order by created_at', [company.id])
    return { company, requests: requests.rows, evidence: evidence.rows }
  })

  app.put('/api/company/profile', async (req) => {
    const user = await requireRole(ctx, req, ['company'])
    const parsed = companySchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(`${parsed.error.issues[0].path.join('.')}: ${parsed.error.issues[0].message}`, 'validation')
    const v = parsed.data
    const domain = websiteDomain(v.website)
    if (!domain) throw badRequest('website: must be a public domain (no IP addresses or localhost)', 'validation')
    const existing = await myCompany(ctx, user.id)
    if (existing && !EDITABLE.includes(existing.status)) throw conflict(`Company details are locked while status is ${existing.status}`, 'locked')
    const params = [user.id, v.legalName, normalizeName(v.legalName), v.country, v.registrationNumber, v.website, domain, v.emailDomain, v.address, v.representativeName, v.representativeRole]
    const { rows } = existing
      ? await ctx.db.query<{ id: string }>(
          `update companies set legal_name=$2, normalized_name=$3, country=$4, registration_number=$5, website=$6, website_domain=$7, email_domain=$8,
             address=$9, representative_name=$10, representative_role=$11, updated_at=now() where owner_user_id=$1 returning id`,
          params,
        )
      : await ctx.db.query<{ id: string }>(
          `insert into companies (owner_user_id, legal_name, normalized_name, country, registration_number, website, website_domain, email_domain, address, representative_name, representative_role)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
          params,
        )
    await audit(ctx.db, { actorUserId: user.id, action: existing ? 'company.updated' : 'company.created', subjectType: 'company', subjectId: rows[0].id, details: { legalName: v.legalName, country: v.country } })
    return { company: await myCompany(ctx, user.id) }
  })

  app.post('/api/company/evidence', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const user = await requireRole(ctx, req, ['company'])
    const company = await myCompany(ctx, user.id)
    if (!company) throw badRequest('Save company details before uploading documents')
    if (!EDITABLE.includes(company.status)) throw conflict('Documents are locked while the request is under review', 'locked')
    const count = await ctx.db.query<{ n: number }>('select count(*)::int as n from company_verification_evidence where company_id = $1', [company.id])
    if (count.rows[0].n >= 8) throw badRequest('Maximum of 8 documents per company')
    const file = await req.file({ limits: { fileSize: ctx.config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } })
    if (!file) throw badRequest('No file uploaded')
    const kindField = file.fields.kind as { value?: string } | undefined
    const kind = z.enum(EVIDENCE_KINDS).safeParse(kindField?.value)
    if (!kind.success) throw badRequest('Choose a document type')
    const buf = await file.toBuffer()
    if (file.file.truncated) throw badRequest(`File exceeds ${ctx.config.MAX_UPLOAD_MB} MB`)
    const mime = sniffMime(buf)
    if (!mime) throw badRequest('Only PDF, PNG or JPEG documents are accepted (checked by file content)', 'invalid_file_type')
    const stored = await storePrivateFile(storage(ctx), buf)
    const dupe = await ctx.db.query<{ company_id: string }>('select company_id from company_verification_evidence where sha256 = $1 and company_id <> $2 limit 1', [stored.sha256, company.id])
    const { rows } = await ctx.db.query<{ id: string }>(
      `insert into company_verification_evidence (company_id, kind, file_name, mime, size_bytes, sha256, storage_key, uploaded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [company.id, kind.data, safeFileName(file.filename), mime, buf.length, stored.sha256, stored.key, user.id],
    )
    if (dupe.rows.length) {
      await raiseFlag(ctx, { subjectType: 'company', subjectId: company.id, subjectUserId: user.id, rule: 'document-reused-by-another-company', risk: 'high', reason: 'An uploaded document is byte-identical to a document submitted by a different company.', evidence: { sha256: stored.sha256 } })
    }
    await audit(ctx.db, { actorUserId: user.id, action: 'company.evidence_uploaded', subjectType: 'company', subjectId: company.id, details: { evidenceId: rows[0].id, kind: kind.data, mime, sha256: stored.sha256 } })
    return { id: rows[0].id, mime, sizeBytes: buf.length, sha256: stored.sha256 }
  })

  app.delete('/api/company/evidence/:id', async (req) => {
    const user = await requireRole(ctx, req, ['company'])
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const company = await myCompany(ctx, user.id)
    if (!company || !EDITABLE.includes(company.status)) throw conflict('Documents are locked', 'locked')
    const { rows } = await ctx.db.query('delete from company_verification_evidence where id = $1 and company_id = $2 and request_id is null returning id', [id, company.id])
    if (!rows.length) throw notFound('Document not found or already attached to a submitted request')
    await audit(ctx.db, { actorUserId: user.id, action: 'company.evidence_deleted', subjectType: 'company', subjectId: company.id, details: { evidenceId: id } })
    return { ok: true }
  })

  app.post('/api/company/verification/submit', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const user = await requireRole(ctx, req, ['company'])
    const company = await myCompany(ctx, user.id)
    if (!company) throw badRequest('Save company details first')
    if (!EDITABLE.includes(company.status)) throw conflict(`Cannot submit while status is ${company.status}`, 'locked')
    const evidence = await ctx.db.query<{ id: string }>('select id from company_verification_evidence where company_id = $1', [company.id])
    if (!evidence.rows.length) throw badRequest('Upload at least one supporting document', 'documents_required')
    const checks = await runCompanyChecks(ctx, company, user.email, evidence.rows.length)
    const { rows } = await ctx.db.query<{ id: string }>(
      "insert into company_verification_requests (company_id, status, submitted_by, checks) values ($1, 'PENDING_REVIEW', $2, $3) returning id",
      [company.id, user.id, JSON.stringify(checks)],
    )
    await ctx.db.query('update company_verification_evidence set request_id = $2 where company_id = $1 and request_id is null', [company.id, rows[0].id])
    await ctx.db.query("update companies set status = 'PENDING_REVIEW', updated_at = now() where id = $1", [company.id])
    const failing = checks.filter((c) => c.status === 'fail')
    const RULES: Record<string, { rule: string; risk: 'low' | 'medium' | 'high' }> = {
      duplicates: { rule: 'duplicate-company-registration', risk: 'high' },
      impersonation: { rule: 'company-impersonation-indicator', risk: 'high' },
      email_reputation: { rule: 'suspicious-email-domain', risk: 'medium' },
      domain_consistency: { rule: 'inconsistent-business-information', risk: 'low' },
    }
    for (const c of failing) {
      const r = RULES[c.key]
      if (r) await raiseFlag(ctx, { subjectType: 'company', subjectId: company.id, subjectUserId: user.id, rule: r.rule, risk: r.risk, reason: `${c.label}: ${c.detail}`, evidence: { check: c.key, requestId: rows[0].id } })
    }
    await audit(ctx.db, { actorUserId: user.id, action: 'company.verification_submitted', subjectType: 'company', subjectId: company.id, details: { requestId: rows[0].id, failedChecks: failing.map((c) => c.key) } })
    return { requestId: rows[0].id, checks }
  })

  app.get('/api/evidence/:id/download', async (req, reply) => {
    const user = await requireUser(ctx, req)
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params)
    const { rows } = await ctx.db.query<{ storage_key: string; mime: string; file_name: string; company_id: string; owner_user_id: string }>(
      'select e.storage_key, e.mime, e.file_name, e.company_id, c.owner_user_id from company_verification_evidence e join companies c on c.id = e.company_id where e.id = $1',
      [id],
    )
    const row = rows[0]
    if (!row) throw notFound()
    if (user.role !== 'admin' && row.owner_user_id !== user.id) throw forbidden('Only the company owner and administrators can open verification documents')
    await audit(ctx.db, { actorUserId: user.id, action: 'company.evidence_viewed', subjectType: 'company', subjectId: row.company_id, details: { evidenceId: id } })
    const buf = await readPrivateFile(storage(ctx), row.storage_key)
    return reply
      .header('Content-Type', row.mime)
      .header('Content-Disposition', `attachment; filename="${row.file_name.replace(/"/g, '')}"`)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .send(buf)
  })
}
