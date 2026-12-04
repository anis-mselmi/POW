import { api as client, unwrap } from '@/api/client'
import type { CompanyStatus, EvidenceRow, LiveCompany, VerificationCheck, VerificationRequestRow } from './verification'

export type FlagStatus = 'open' | 'investigating' | 'confirmed' | 'dismissed'
export type RiskLevel = 'low' | 'medium' | 'high'

export interface FraudFlag {
  id: string
  subject_type: string
  subject_id: string
  subject_email: string | null
  rule: string
  risk: RiskLevel
  reason: string
  evidence: Record<string, unknown>
  status: FlagStatus
  appeal_text: string | null
  appealed_at: string | null
  resolution_note: string | null
  reviewer_name: string | null
  created_at: string
}

export interface QueueRow {
  id: string
  legal_name: string
  country: string
  website: string
  status: CompanyStatus
  owner_email: string
  request_id: string | null
  submitted_at: string | null
  checks: VerificationCheck[] | null
}

export interface AuditEntry {
  id: number
  action: string
  subject_type: string | null
  subject_id: string | null
  details: Record<string, unknown>
  created_at: string
  actor_name: string | null
  actor_email: string | null
}

export interface LiveReport {
  id: string
  target_type: string
  target_id: string
  reason: string
  details: string
  status: 'open' | 'investigating' | 'resolved' | 'dismissed'
  resolution_note: string | null
  reporter_email: string
  created_at: string
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v))

type CompanyDetail = {
  company: LiveCompany & { owner_email: string; owner_name: string }
  requests: VerificationRequestRow[]
  evidence: EvidenceRow[]
  flags: FraudFlag[]
  history: AuditEntry[]
}

/** Admin endpoints of the POW API, mapped to the shapes the admin pages use (string ids, wrapped lists). */
export const adminApi = {
  queue: async (): Promise<{ companies: QueueRow[] }> => {
    const rows = unwrap(await client.GET('/api/admin/verification/queue'))
    return {
      companies: rows.map((r) => ({
        id: String(r.company_id),
        legal_name: r.legal_name,
        country: r.country,
        website: r.website,
        status: r.status as CompanyStatus,
        owner_email: r.owner_email,
        request_id: str(r.request_id),
        submitted_at: r.submitted_at ?? null,
        checks: null,
      })),
    }
  },
  company: async (id: string): Promise<CompanyDetail> => {
    const d = unwrap(await client.GET('/api/admin/verification/{company_id}', { params: { path: { company_id: Number(id) } } })) as unknown as {
      company: LiveCompany
      owner_email: string
      requests: VerificationRequestRow[]
      evidence: EvidenceRow[]
      flags: FraudFlag[]
    }
    return {
      company: { ...d.company, id: String(d.company.id), owner_email: d.owner_email, owner_name: '' },
      requests: d.requests.map((r) => ({ ...r, id: String(r.id) })),
      evidence: d.evidence.map((e) => ({ ...e, id: String(e.id), request_id: str(e.request_id) })),
      flags: d.flags.map((f) => ({ ...f, id: String(f.id) })),
      history: [],
    }
  },
  decide: async (requestId: string, body: { decision: 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED'; note: string; acknowledgeFailedChecks: boolean }) =>
    unwrap(
      await client.POST('/api/admin/verification/requests/{request_id}/decision', {
        params: { path: { request_id: Number(requestId) } },
        body: { decision: body.decision, note: body.note, acknowledge_failed_checks: body.acknowledgeFailedChecks },
      }),
    ),
  flags: async (): Promise<{ flags: FraudFlag[] }> => ({
    flags: unwrap(await client.GET('/api/admin/fraud/flags')).map((f) => ({
      ...f,
      id: String(f.id),
      subject_id: String(f.subject_id),
      subject_email: f.subject_email ?? null,
      risk: f.risk as RiskLevel,
      status: f.status as FlagStatus,
      appeal_text: f.appeal_text || null,
      appealed_at: f.appealed_at ?? null,
      resolution_note: f.resolution_note || null,
      evidence: {},
      reviewer_name: null,
    })),
  }),
  updateFlag: async (id: string, status: FlagStatus, note: string) =>
    unwrap(await client.PATCH('/api/admin/fraud/flags/{flag_id}', { params: { path: { flag_id: Number(id) } }, body: { status, note } })),
  reports: async (): Promise<{ reports: LiveReport[] }> => ({
    reports: unwrap(await client.GET('/api/admin/fraud/reports')).map((r) => ({
      ...r,
      id: String(r.id),
      status: r.status as LiveReport['status'],
      resolution_note: r.resolution_note || null,
    })),
  }),
  updateReport: async (id: string, status: 'investigating' | 'resolved' | 'dismissed', note: string) =>
    unwrap(await client.PATCH('/api/admin/fraud/reports/{report_id}', { params: { path: { report_id: Number(id) } }, body: { status, note } })),
  audit: async (): Promise<{ entries: AuditEntry[] }> => ({
    entries: unwrap(await client.GET('/api/admin/audit', { params: { query: { limit: 150 } } })).map((e) => ({
      ...e,
      subject_type: e.subject_type || null,
      subject_id: str(e.subject_id),
      actor_name: null,
      actor_email: e.actor_email ?? null,
      details: (e.details ?? {}) as Record<string, unknown>,
    })),
  }),
}

/** The current user's own fraud flags and appeals. */
export const fraudApi = {
  myFlags: async () => ({
    flags: unwrap(await client.GET('/api/fraud/my-flags')).map((f) => ({
      ...f,
      id: String(f.id),
      risk: f.risk as RiskLevel,
      status: f.status as FlagStatus,
      appeal_text: f.appeal_text || null,
      appealed_at: f.appealed_at ?? null,
      resolution_note: f.resolution_note || null,
      created_at: f.created_at,
    })),
  }),
  appeal: async (id: string, text: string) => unwrap(await client.POST('/api/fraud/flags/{flag_id}/appeal', { params: { path: { flag_id: Number(id) } }, body: { text } })),
}
