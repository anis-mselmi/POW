import { Link } from 'react-router-dom'
import { Award, ExternalLink, Loader2, ShieldCheck } from 'lucide-react'
import { useMyCertificates } from '@/api/certificates'
import { formatDate, initials } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, PageHeader, PrototypeNotice, TechTags } from '@/components/shared/Blocks'

export default function MyCertificatesPage() {
  const query = useMyCertificates()
  const certs = [...(query.data ?? [])].sort((a, b) => b.issued_at.localeCompare(a.issued_at))

  return (
    <div>
      <PageHeader eyebrow="Recognition" title="Verified contribution certificates" description="Issued by company reviewers after your contribution was accepted." />
      {certs.some((c) => c.synthetic) && <PrototypeNotice className="mb-6">Demo account: these certificates come from seeded data.</PrototypeNotice>}
      {query.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading certificates" />
      ) : certs.length === 0 ? (
        <EmptyState icon={Award} title="No certificates yet" description="Complete a challenge and get your contribution accepted to earn one." action={<Button asChild><Link to="/challenges">Find a challenge</Link></Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {certs.map((c) => (
            <Card key={c.public_id} className="gap-4 p-5">
              <div className="flex items-start gap-3">
                <CompanyAvatar company={{ name: c.company_name, initials: initials(c.company_name), color: '#17181b' }} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{c.challenge_title}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.company_name} · approved by {c.reviewer_name} · {formatDate(c.issued_at)}
                  </div>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 text-xs font-medium text-green-700 dark:text-green-300">
                  <ShieldCheck className="size-3" /> {c.status}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">{c.summary}</p>
              <TechTags items={c.technologies} />
              <div className="flex items-center justify-between border-t pt-3">
                <span className="font-mono text-xs text-muted-foreground">{c.public_id}</span>
                <div className="flex gap-2">
                  {c.verification_path && (
                    <Button asChild variant="ghost" size="sm">
                      <Link to={c.verification_path}>
                        <ExternalLink /> Verify
                      </Link>
                    </Button>
                  )}
                  <Button asChild size="sm">
                    <Link to={`/certificates/${c.public_id}`}>View certificate</Link>
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
