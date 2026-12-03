import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Copy, ExternalLink, Printer, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { formatDate, verificationUrl } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CertificateDocument } from '@/components/shared/CertificateDocument'
import { EmptyState, PrototypeNotice, Stat, TechTags } from '@/components/shared/Blocks'

export default function CertificateViewerPage() {
  const { id } = useParams()
  const cert = useAppStore((s) => s.certificates.find((c) => c.id === id))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === cert?.engineerId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === cert?.companyId))

  if (!cert) return <EmptyState title="Certificate not found" description={`No certificate with ID ${id} exists in this demo.`} action={<Button asChild><Link to="/certificates">My certificates</Link></Button>} />

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(verificationUrl(cert.id))
      toast.success('Verification link copied')
    } catch {
      toast.info(verificationUrl(cert.id))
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
          <p className="font-mono text-sm text-muted-foreground">{cert.id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={copy}><Copy /> Copy verification link</Button>
          <Button asChild variant="outline"><Link to={`/verify/${cert.id}`}><ExternalLink /> Verification page</Link></Button>
          <Button onClick={() => window.print()}><Printer /> Print / Save as PDF</Button>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <CertificateDocument certificate={cert} engineer={engineer} company={company} className="print-area" />
        <Card className="gap-4 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-green-600" /> Record details</div>
          <dl className="grid gap-3">
            <Stat label="Recipient" value={<Link to={`/portfolio/${engineer?.id}`} className="hover:underline">{engineer?.fullName}</Link>} />
            <Stat label="Issuer" value={company?.name} />
            <Stat label="Approved by" value={`${cert.reviewerName} (company reviewer)`} />
            <Stat label="Issued" value={formatDate(cert.issuedAt)} />
            <Stat label="Overall evaluation" value={`${cert.overallScore}%`} />
            <Stat label="Status" value={<span className="capitalize text-green-700 dark:text-green-400">{cert.status}</span>} />
          </dl>
          <div>
            <div className="mb-1.5 text-xs text-muted-foreground">Demonstrated technologies</div>
            <TechTags items={cert.technologies} />
          </div>
          <PrototypeNotice>Prototype certificate — issued from local demo data, with no digital signature or independent trust anchor.</PrototypeNotice>
        </Card>
      </div>
    </div>
  )
}
