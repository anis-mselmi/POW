import { api as client, unwrap } from '@/api/client'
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

type VerificationState = { company: LiveCompany | null; requests: VerificationRequestRow[]; evidence: EvidenceRow[] }

/** Company verification on the POW API (session cookie + Django CSRF). Ids are numbers on the server, strings here. */
export const companyVerificationApi = {
  get: async (): Promise<VerificationState> => unwrap(await client.GET('/api/company/verification')) as unknown as VerificationState,
  save: async (input: CompanyInput): Promise<{ company: LiveCompany }> => {
    const body = {
      legal_name: input.legalName,
      country: input.country,
      registration_number: input.registrationNumber || null,
      website: input.website,
      email_domain: input.emailDomain,
      address: input.address,
      representative_name: input.representativeName,
      representative_role: input.representativeRole,
    }
    return { company: unwrap(await client.PUT('/api/company/profile', { body })) as unknown as LiveCompany }
  },
  upload: async (file: File, kind: string): Promise<VerificationState> => {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const result = await client.POST('/api/company/evidence', { body: form as never, bodySerializer: (b) => b as unknown as FormData })
    return unwrap(result) as unknown as VerificationState
  },
  removeEvidence: async (id: string): Promise<VerificationState> =>
    unwrap(await client.DELETE('/api/company/evidence/{evidence_id}', { params: { path: { evidence_id: Number(id) } } })) as unknown as VerificationState,
  submit: async (): Promise<{ requestId: string; checks: VerificationCheck[] }> => {
    const out = unwrap(await client.POST('/api/company/verification/submit'))
    return { requestId: String(out.request_id), checks: out.checks as VerificationCheck[] }
  },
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
  VERIFIED: { label: 'Verified', description: 'Documents reviewed and approved by a POW administrator, with automated domain and duplicate checks recorded.' },
  REJECTED: { label: 'Rejected', description: 'An administrator rejected the request. Read the note, correct the information and resubmit.' },
  MORE_INFORMATION_REQUIRED: { label: 'More information required', description: 'An administrator needs additional information before deciding.' },
}
