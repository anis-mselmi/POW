import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileUp, Loader2, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { isLive } from '@/services/api'
import { useLiveSession } from '@/services/live-session'
import { companyVerificationApi, STATUS_COPY, type CompanyInput, type EvidenceRow, type LiveCompany, type VerificationRequestRow } from '@/services/verification'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, PageHeader, PrototypeNotice, SectionTitle } from '@/components/shared/Blocks'
import { LiveVerificationBadge } from '@/components/shared/Avatars'
import { CheckList } from '@/components/shared/CheckList'

const KINDS = [
  ['business-registration', 'Business registration extract'],
  ['tax-certificate', 'Tax registration certificate'],
  ['proof-of-address', 'Proof of address'],
  ['representative-authorization', 'Representative authorization'],
  ['other', 'Other supporting document'],
] as const

const FIELDS: [keyof CompanyInput, string, string][] = [
  ['legalName', 'Legal company name', 'NovaGrid Systems SARL'],
  ['country', 'Country (ISO code)', 'TN'],
  ['registrationNumber', 'Business registration number', 'Registre national des entreprises ID'],
  ['website', 'Official website', 'https://company.com'],
  ['emailDomain', 'Company email domain', 'company.com'],
  ['address', 'Registered address', 'Street, city, postcode'],
  ['representativeName', 'Authorized representative', 'Full name'],
  ['representativeRole', 'Representative’s role', 'CEO, HR Director…'],
]

const toInput = (c: LiveCompany | null): CompanyInput => ({
  legalName: c?.legal_name ?? '',
  country: c?.country ?? 'TN',
  registrationNumber: c?.registration_number ?? '',
  website: c?.website ?? 'https://',
  emailDomain: c?.email_domain ?? '',
  address: c?.address ?? '',
  representativeName: c?.representative_name ?? '',
  representativeRole: c?.representative_role ?? '',
})

function LiveVerification() {
  const [data, setData] = useState<{ company: LiveCompany | null; requests: VerificationRequestRow[]; evidence: EvidenceRow[] } | null>(null)
  const [form, setForm] = useState<CompanyInput>(toInput(null))
  const [kind, setKind] = useState<string>('business-registration')
  const [busy, setBusy] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const d = await companyVerificationApi.get()
    setData(d)
    setForm(toInput(d.company))
  }, [])
  useEffect(() => {
    let alive = true
    companyVerificationApi
      .get()
      .then((d) => {
        if (!alive) return
        setData(d)
        setForm(toInput(d.company))
      })
      .catch((e: Error) => toast.error(e.message))
    return () => {
      alive = false
    }
  }, [])

  const run = async (label: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(label)
    try {
      await fn()
      toast.success(success)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(null)
    }
  }

  if (!data) return <Loader2 className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" />
  const status = data.company?.status ?? 'UNVERIFIED'
  const editable = ['UNVERIFIED', 'MORE_INFORMATION_REQUIRED', 'REJECTED'].includes(status)
  const latest = data.requests[0]
  const pendingDocs = data.evidence.filter((e) => !e.request_id)

  return (
    <div className="space-y-6">
      <Card className="gap-3 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <LiveVerificationBadge status={status} />
          <span className="text-sm text-muted-foreground">{STATUS_COPY[status].description}</span>
        </div>
        {latest?.admin_note && <p className="border-l-[3px] border-marker pl-3 text-sm">Administrator note: {latest.admin_note}</p>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card className="gap-5 p-6">
          <SectionTitle title="Business information" className="mb-0" />
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map(([key, label, ph]) => (
              <div key={key} className={cn('space-y-1.5', (key === 'address' || key === 'legalName') && 'sm:col-span-2')}>
                <Label htmlFor={`cv-${key}`}>{label}</Label>
                <Input id={`cv-${key}`} value={form[key] ?? ''} placeholder={ph} disabled={!editable} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <Button disabled={!editable || busy !== null} onClick={() => run('save', () => companyVerificationApi.save(form), 'Company details saved')}>
              {busy === 'save' && <Loader2 className="animate-spin" />} Save details
            </Button>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="gap-4 p-5">
            <SectionTitle title="Supporting documents" className="mb-0" />
            <p className="text-xs text-muted-foreground">PDF, PNG or JPEG, up to 10 MB. The type is checked from the file content. Documents are stored privately and visible only to you and administrators.</p>
            {data.evidence.length === 0 && <p className="text-sm text-muted-foreground">No documents yet.</p>}
            <ul className="space-y-1.5">
              {data.evidence.map((e) => (
                <li key={e.id} className="flex items-center gap-2 text-sm">
                  <a href={`/api/evidence/${e.id}/download`} className="min-w-0 flex-1 truncate underline decoration-foreground/30 underline-offset-2">
                    {e.file_name}
                  </a>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{e.kind}</span>
                  {editable && !e.request_id && (
                    <Button variant="ghost" size="icon-xs" aria-label={`Remove ${e.file_name}`} onClick={() => run('rm', () => companyVerificationApi.removeEvidence(e.id), 'Document removed')}>
                      <Trash2 />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {editable && data.company && (
              <div className="space-y-2 border-t pt-3">
                <Select value={kind} onValueChange={setKind}>
                  <SelectTrigger className="w-full" aria-label="Document type"><SelectValue /></SelectTrigger>
                  <SelectContent>{KINDS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  className="hidden"
                  onChange={(ev) => {
                    const f = ev.target.files?.[0]
                    if (f) void run('upload', () => companyVerificationApi.upload(f, kind), 'Document uploaded')
                    ev.target.value = ''
                  }}
                />
                <Button variant="outline" className="w-full" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
                  {busy === 'upload' ? <Loader2 className="animate-spin" /> : <FileUp />} Upload document
                </Button>
              </div>
            )}
            {!data.company && <p className="text-xs text-muted-foreground">Save your company details first.</p>}
          </Card>
          {editable && data.company && (
            <Button className="w-full" size="lg" disabled={busy !== null || data.evidence.length === 0} onClick={() => run('submit', () => companyVerificationApi.submit(), 'Submitted for admin review')}>
              {busy === 'submit' ? <Loader2 className="animate-spin" /> : <Send />} Submit for verification
              {pendingDocs.length > 0 && <span className="font-mono text-xs opacity-70">· {pendingDocs.length} new doc(s)</span>}
            </Button>
          )}
        </div>
      </div>

      {data.requests.length > 0 && (
        <Card className="gap-5 p-6">
          <SectionTitle title="Verification history" className="mb-0" />
          {data.requests.map((r) => (
            <div key={r.id} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{STATUS_COPY[r.status].label}</span>
                <span className="text-muted-foreground">submitted {formatDateTime(r.created_at)}</span>
                {r.reviewed_at && <span className="text-muted-foreground">· decided {formatDateTime(r.reviewed_at)}</span>}
              </div>
              <CheckList checks={r.checks} />
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

export default function CompanyVerificationPage() {
  const user = useLiveSession((s) => s.user)
  const ready = useLiveSession((s) => s.ready)
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow="Trust & safety"
        title="Company verification"
        description="Verification combines automated checks (domain consistency, MX records, duplicates, impersonation, disposable email) with a documented decision by a SkillBridge administrator."
      />
      {!isLive ? (
        <div className="space-y-4">
          <PrototypeNotice>
            Demo mode: the fictional companies in this demo carry a dashed “demo” label instead of a verification badge. Real verification requests need live mode and a live company account.
          </PrototypeNotice>
          <EmptyState title="Live mode required" description="Run the API and set VITE_APP_MODE=live to submit a real verification request." />
        </div>
      ) : !ready ? null : !user ? (
        <EmptyState title="Sign in to a live company account" description="Verification evidence is tied to a real authenticated account, not to a demo identity." action={<Button asChild><Link to="/account">Open live account</Link></Button>} />
      ) : user.role !== 'company' ? (
        <EmptyState title="Live company account required" description={`You are signed in as a live ${user.role}. Create a company account to request verification.`} />
      ) : (
        <LiveVerification />
      )}
      <p className="mt-6 text-xs text-muted-foreground">
        No official business-registry API is consulted (none is configured for Tunisia or other countries). The registration number is checked manually by an administrator, and the badge text says exactly that.
      </p>
    </div>
  )
}
