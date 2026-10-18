import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { AlertTriangle, BadgeCheck, FlaskConical, Search, ShieldX } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { CompanyAvatar, UserAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { Stat, TechTags } from '@/components/shared/Blocks'

export default function VerifyPage() {
  const { certificateId = '' } = useParams()
  const cert = useAppStore((s) => s.certificates.find((c) => c.id.toLowerCase() === certificateId.toLowerCase()))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === cert?.engineerId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === cert?.companyId))
  const submission = useAppStore((s) => s.submissions.find((x) => x.id === cert?.submissionId))
  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Certificate verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">Look up a SkillBridge AI contribution certificate by its ID.</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
        <FlaskConical className="mt-0.5 size-5 shrink-0" />
        <div>
          <div className="font-semibold">Prototype verification simulation</div>
          This page reads certificate records stored in this browser (seeded demo data plus anything issued during the demo). It does not provide cryptographic verification or independent trust.
        </div>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (query.trim()) navigate(`/verify/${query.trim()}`)
        }}
      >
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. SB-2026-0398" aria-label="Certificate ID" className="font-mono" />
        <Button type="submit" variant="outline"><Search /> Verify</Button>
      </form>

      {cert ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="gap-0 overflow-hidden p-0">
            <div className="flex items-center gap-3 border-b bg-green-500/10 px-6 py-4">
              <BadgeCheck className="size-7 text-green-600" />
              <div>
                <div className="font-semibold text-green-800 dark:text-green-300">Record found · status: {cert.status}</div>
                <div className="font-mono text-xs text-muted-foreground">{cert.id}</div>
              </div>
            </div>
            <div className="grid gap-6 p-6 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <UserAvatar name={engineer?.fullName ?? '?'} color={engineer?.avatarColor} />
                <div>
                  <div className="text-xs text-muted-foreground">Recipient</div>
                  <Link to={`/portfolio/${engineer?.id}`} className="font-medium hover:underline">{engineer?.fullName}</Link>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <CompanyAvatar company={company} />
                <div>
                  <div className="text-xs text-muted-foreground">Issuer</div>
                  <div className="flex items-center gap-1 font-medium">{company?.name} {company && <VerificationBadge status={company.verification} />}</div>
                </div>
              </div>
              <dl className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
                <Stat label="Challenge" value={cert.challengeTitle} />
                <Stat label="Issue date" value={formatDate(cert.issuedAt)} />
                <Stat label="Approved by" value={cert.reviewerName} />
              </dl>
              <div className="sm:col-span-2">
                <div className="mb-1 text-xs text-muted-foreground">Contribution details</div>
                <p className="text-sm">{cert.summary}</p>
                <TechTags items={cert.technologies} className="mt-3" />
              </div>
              {submission?.prUrl && (
                <div className="sm:col-span-2 text-sm">
                  <span className="text-muted-foreground">Evidence: </span>
                  <a href={submission.prUrl} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">{submission.prUrl}</a>
                </div>
              )}
            </div>
          </Card>
        </motion.div>
      ) : (
        <Card className="items-center gap-3 p-8 text-center">
          <ShieldX className="size-10 text-red-500" />
          <div className="font-semibold">No certificate found for “{certificateId}”</div>
          <p className="max-w-md text-sm text-muted-foreground">Check the ID and try again. Certificates issued in another browser will not appear here, because this prototype stores records locally.</p>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><AlertTriangle className="size-3.5" /> Try SB-2026-0398 or SB-2026-0412</div>
        </Card>
      )}
    </div>
  )
}
