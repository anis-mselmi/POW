import { api } from './api'
import type { EvidenceCheck } from '@/types'

export type CompanyStatus = 'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED'
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'not-performed'

export interface VerificationCheck {
  key: string
  label: string
  status: CheckStatus
  detail: string
}

export interface LiveCompany {
  id: string
  legal_name: string
  country: string
  registration_number: string | null
  website: string
  email_domain: string
  address: string
  representative_name: string
  representative_role: string
  status: CompanyStatus
  verified_at: string | null
  updated_at: string
}

export interface VerificationRequestRow {
  id: string
  status: Exclude<CompanyStatus, 'UNVERIFIED'>
  checks: VerificationCheck[]
  admin_note: string | null
  reviewed_at: string | null
  created_at: string
  reviewer_name?: string | null
}

export interface EvidenceRow {
  id: string
  kind: string
  file_name: string
  mime: string
  size_bytes: number
  sha256: string
  created_at: string
  request_id?: string | null
}

export interface CompanyInput {
  legalName: string
  country: string
  registrationNumber?: string
  website: string
  emailDomain: string
  address: string
  representativeName: string
  representativeRole: string
}

export const companyVerificationApi = {
  get: () => api<{ company: LiveCompany | null; requests: VerificationRequestRow[]; evidence: EvidenceRow[] }>('/api/company/verification'),
  save: (input: CompanyInput) => api<{ company: LiveCompany }>('/api/company/profile', { method: 'PUT', body: input }),
  upload: (file: File, kind: string) => {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    return api<{ id: string }>('/api/company/evidence', { form })
  },
  removeEvidence: (id: string) => api(`/api/company/evidence/${id}`, { method: 'DELETE', body: {} }),
  submit: () => api<{ requestId: string; checks: VerificationCheck[] }>('/api/company/verification/submit', { method: 'POST', body: {} }),
}

export const evidenceApi = {
  githubPr: (input: { url: string; expectedRepoUrl?: string; challengeRef?: string; submissionRef?: string }) =>
    api<Extract<EvidenceCheck, { kind: 'github-pr' }>['result']>('/api/verification/github-pr', { body: input }),
  figmaFile: (input: { url: string; challengeRef?: string; submissionRef?: string }) =>
    api<Extract<EvidenceCheck, { kind: 'figma-file' }>['result']>('/api/verification/figma-file', { body: input }),
}

export const STATUS_COPY: Record<CompanyStatus, { label: string; description: string }> = {
  UNVERIFIED: { label: 'Unverified', description: 'No verification request submitted yet.' },
  PENDING_REVIEW: { label: 'Pending review', description: 'Automated checks ran; an administrator is reviewing your evidence.' },
  VERIFIED: { label: 'Verified', description: 'Documents reviewed and approved by a SkillBridge administrator, with automated domain and duplicate checks recorded.' },
  REJECTED: { label: 'Rejected', description: 'An administrator rejected the request. Read the note, correct the information and resubmit.' },
  MORE_INFORMATION_REQUIRED: { label: 'More information required', description: 'An administrator needs additional information before deciding.' },
}
