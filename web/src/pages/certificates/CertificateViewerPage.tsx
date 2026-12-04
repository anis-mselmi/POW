import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Copy, ExternalLink, Loader2, Printer, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useCertificate, verificationLink } from '@/api/certificates'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CertificateDocument } from '@/components/shared/CertificateDocument'
import { EmptyState, PrototypeNotice, Stat, TechTags } from '@/components/shared/Blocks'

export default function CertificateViewerPage() {
  const { id = '' } = useParams()
  const query = useCertificate(id)
  const cert = query.data

  if (query.isPending) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading certificate">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!cert) return <EmptyState title="Certificate not found" description={query.error?.message ?? `No certificate with ID ${id}.`} action={<Button asChild><Link to="/certificates">My certificates</Link></Button>} />

  const verifyUrl = verificationLink(cert.verification_path, cert.public_id)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl)
      toast.success('Verification link copied')
    } catch {
      toast.info(verifyUrl)
    }
  }

  return (
    <div className="space-y-6">
      <Link to="/certificates" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Certificates
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Verified contribution certificate</h1>
          <p className="font-mono text-sm text-muted-foreground">{cert.public_id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {cert.verification_path && (
            <>
              <Button variant="outline" onClick={copy}>
                <Copy /> Copy verification link
              </Button>
              <Button asChild variant="outline">
                <Link to={cert.verification_path}>
                  <ExternalLink /> Verification page
                </Link>
              </Button>
            </>
          )}
          <Button onClick={() => window.print()}>
            <Printer /> Print / Save as PDF
          </Button>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <CertificateDocument
          className="print-area"
          certificate={{
            publicId: cert.public_id,
            engineerName: cert.engineer_name,
            companyName: cert.company_name,
            challengeTitle: cert.challenge_title,
            summary: cert.summary,
            technologies: cert.technologies,
            reviewerName: cert.reviewer_name,
            overallScore: cert.overall_score,
            issuedAt: cert.issued_at,
            verifyUrl,
            synthetic: cert.synthetic,
          }}
        />
        <Card className="gap-4 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4 text-green-600" /> Record details
          </div>
          <dl className="grid gap-3">
            <Stat label="Recipient" value={cert.engineer_name} />
            <Stat label="Issuer" value={cert.company_name} />
            <Stat label="Approved by" value={`${cert.reviewer_name} (company reviewer)`} />
            <Stat label="Issued" value={formatDate(cert.issued_at)} />
            <Stat label="Overall evaluation" value={`${cert.overall_score}%`} />
            <Stat label="Status" value={<span className="capitalize text-green-700 dark:text-green-400">{cert.status}</span>} />
          </dl>
          <div>
            <div className="mb-1.5 text-xs text-muted-foreground">Demonstrated technologies</div>
            <TechTags items={cert.technologies} />
          </div>
          <p className="text-xs text-muted-foreground">
            The verification link carries a code signed by POW (HMAC). Anyone with the link can confirm this record on the server; the code is shown only to you.
          </p>
          {cert.synthetic && <PrototypeNotice>Demo record from seeded data. It does not describe a real contribution.</PrototypeNotice>}
        </Card>
      </div>
    </div>
  )
}
