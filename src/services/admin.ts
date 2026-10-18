import { api } from './api'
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

export const adminApi = {
  queue: () => api<{ companies: QueueRow[] }>('/api/admin/verification/queue'),
  company: (id: string) =>
    api<{ company: LiveCompany & { owner_email: string; owner_name: string }; requests: VerificationRequestRow[]; evidence: EvidenceRow[]; flags: FraudFlag[]; history: AuditEntry[] }>(`/api/admin/verification/${id}`),
  decide: (requestId: string, body: { decision: 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED'; note: string; acknowledgeFailedChecks: boolean }) =>
    api(`/api/admin/verification/requests/${requestId}/decision`, { body }),
  flags: () => api<{ flags: FraudFlag[] }>('/api/admin/fraud/flags'),
  updateFlag: (id: string, status: FlagStatus, note: string) => api(`/api/admin/fraud/flags/${id}`, { method: 'PATCH', body: { status, note } }),
  reports: () => api<{ reports: LiveReport[] }>('/api/admin/fraud/reports'),
  updateReport: (id: string, status: 'investigating' | 'resolved' | 'dismissed', note: string) => api(`/api/admin/fraud/reports/${id}`, { method: 'PATCH', body: { status, note } }),
  audit: () => api<{ entries: AuditEntry[] }>('/api/admin/audit?limit=150'),
}

export const fraudApi = {
  report: (body: { targetType: 'user' | 'company' | 'challenge' | 'submission'; targetId: string; reason: string; details: string }) => api<{ id: string }>('/api/fraud/reports', { body }),
  myFlags: () => api<{ flags: Omit<FraudFlag, 'subject_type' | 'subject_id' | 'subject_email' | 'evidence' | 'reviewer_name'>[] }>('/api/fraud/my-flags'),
  appeal: (id: string, text: string) => api(`/api/fraud/flags/${id}/appeal`, { body: { text } }),
  checkChallenge: (body: { challenge: unknown; siblings: unknown[]; record: boolean }) =>
    api<{ indicators: { rule: string; risk: RiskLevel; reason: string; evidence: Record<string, unknown> }[] }>('/api/fraud/challenge-check', { body }),
}
