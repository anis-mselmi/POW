import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Globe, Loader2, MapPin } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { cardView, companyView } from '@/api/challenges'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, LiveVerificationBadge, VerificationBadge } from '@/components/shared/Avatars'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { EmptyState, SectionTitle } from '@/components/shared/Blocks'
import { ReportDialog } from '@/components/shared/ReportDialog'

export default function CompanyProfilePage() {
  const id = Number(useParams().id)
  const query = useQuery({
    queryKey: ['company-profile', id],
    enabled: Number.isInteger(id) && id > 0,
    queryFn: async () => unwrap(await api.GET('/api/companies/{company_id}', { params: { path: { company_id: id } } })),
  })
  const company = query.data

  if (query.isPending && Number.isInteger(id)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading company">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!company) return <EmptyState title="Company not found" action={<Button asChild><Link to="/challenges">Back to marketplace</Link></Button>} />

  const view = companyView({ id: company.id, name: company.name, verified: company.verified, synthetic: company.synthetic })
  const facts = [company.industry, company.size_label && `${company.size_label} employees`, company.founded_year && `Founded ${company.founded_year}`].filter(Boolean)

  return (
    <div className="space-y-6">
      <Link to="/challenges" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Marketplace
      </Link>
      <Card className="gap-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <CompanyAvatar company={view} size="xl" />
          <div className="flex-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold">
              {company.name} {company.synthetic ? <VerificationBadge status={view.verification} showLabel /> : company.verified && <LiveVerificationBadge status="VERIFIED" />}
            </h1>
            {facts.length > 0 && <p className="text-sm text-muted-foreground">{facts.join(' · ')}</p>}
            <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
              <span className="flex items-center gap-1">
                <MapPin className="size-4" /> {company.location}
              </span>
              {company.website && (
                <span className="flex items-center gap-1">
                  <Globe className="size-4" /> {company.website.replace(/^https?:\/\//, '')}
                  {company.synthetic && ' (fictional)'}
                </span>
              )}
            </div>
          </div>
          <ReportDialog type="user" targetId={String(company.id)} targetLabel={`Company “${company.name}”`} apiTarget={{ targetType: 'company', targetId: String(company.id) }} />
        </div>
        {company.description && <p className="text-sm text-muted-foreground">{company.description}</p>}
      </Card>
      <div>
        <SectionTitle title={`Open challenges (${company.challenges.length})`} />
        {company.challenges.length === 0 ? (
          <EmptyState title="No open challenges" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {company.challenges.map((c, i) => (
              <ChallengeCard key={c.id} challenge={cardView(c)} company={view} applicants={c.applicants} index={i} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
