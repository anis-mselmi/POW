import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Award, ExternalLink, ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useCompanyMap, useCurrentEngineer } from '@/hooks/use-session'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, PageHeader, PrototypeNotice, TechTags } from '@/components/shared/Blocks'

export default function MyCertificatesPage() {
  const engineer = useCurrentEngineer()
  const all = useAppStore((s) => s.certificates)
  const companies = useCompanyMap()
  const certs = useMemo(() => all.filter((c) => c.engineerId === engineer?.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)), [all, engineer])

  return (
    <div>
      <PageHeader eyebrow="Recognition" title="Verified contribution certificates" description="Issued by company reviewers after your contribution was accepted." />
      <PrototypeNotice className="mb-6">Demo certificates. The verification page reads this browser’s local data and does not provide cryptographic proof.</PrototypeNotice>
      {certs.length === 0 ? (
        <EmptyState icon={Award} title="No certificates yet" description="Complete a challenge and get your contribution accepted to earn one." action={<Button asChild><Link to="/challenges">Find a challenge</Link></Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {certs.map((c) => {
            const company = companies.get(c.companyId)
            return (
              <Card key={c.id} className="gap-4 p-5">
                <div className="flex items-start gap-3">
                  <CompanyAvatar company={company} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{c.challengeTitle}</div>
                    <div className="text-xs text-muted-foreground">{company?.name} · approved by {c.reviewerName} · {formatDate(c.issuedAt)}</div>
                  </div>
                  <span className="flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 text-xs font-medium text-green-700 dark:text-green-300"><ShieldCheck className="size-3" /> {c.status}</span>
                </div>
                <p className="text-sm text-muted-foreground">{c.summary}</p>
                <TechTags items={c.technologies} />
                <div className="flex items-center justify-between border-t pt-3">
                  <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
                  <div className="flex gap-2">
                    <Button asChild variant="ghost" size="sm"><Link to={`/verify/${c.id}`}><ExternalLink /> Verify</Link></Button>
                    <Button asChild size="sm"><Link to={`/certificates/${c.id}`}>View certificate</Link></Button>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
