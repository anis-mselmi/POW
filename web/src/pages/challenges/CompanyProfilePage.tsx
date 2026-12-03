import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Briefcase, Globe, MapPin } from 'lucide-react'
import { useMemo } from 'react'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount } from '@/hooks/use-session'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { EmptyState, SectionTitle } from '@/components/shared/Blocks'
import { ReportDialog } from '@/components/shared/ReportDialog'

export default function CompanyProfilePage() {
  const { id } = useParams()
  const company = useAppStore((s) => s.companies.find((c) => c.id === id))
  const allChallenges = useAppStore((s) => s.challenges)
  const allVacancies = useAppStore((s) => s.vacancies)
  const certificates = useAppStore((s) => s.certificates)
  const applicants = useApplicantCount()
  const challenges = useMemo(() => allChallenges.filter((c) => c.companyId === id && c.status === 'published'), [allChallenges, id])
  const vacancies = useMemo(() => allVacancies.filter((v) => v.companyId === id && v.open), [allVacancies, id])
  const issued = certificates.filter((c) => c.companyId === id).length

  if (!company) return <EmptyState title="Company not found" action={<Button asChild><Link to="/challenges">Back to marketplace</Link></Button>} />

  return (
    <div className="space-y-6">
      <Link to="/challenges" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Marketplace
      </Link>
      <Card className="gap-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <CompanyAvatar company={company} size="xl" />
          <div className="flex-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold">
              {company.name} <VerificationBadge status={company.verification} showLabel />
            </h1>
            <p className="text-sm text-muted-foreground">{company.industry} · {company.size} · Founded {company.founded}</p>
            <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
              <span className="flex items-center gap-1"><MapPin className="size-4" /> {company.location}</span>
              {company.website && <span className="flex items-center gap-1"><Globe className="size-4" /> {company.website.replace('https://', '')} (fictional)</span>}
            </div>
          </div>
          <ReportDialog type="user" targetId={company.id} targetLabel={`Company “${company.name}”`} />
        </div>
        <p className="text-sm text-muted-foreground">{company.description}</p>
        <div className="grid grid-cols-3 gap-4 border-t pt-4 text-center">
          <div><div className="text-xl font-semibold">{challenges.length}</div><div className="text-xs text-muted-foreground">Open challenges</div></div>
          <div><div className="text-xl font-semibold">{vacancies.length}</div><div className="text-xs text-muted-foreground">Open vacancies</div></div>
          <div><div className="text-xl font-semibold">{issued}</div><div className="text-xs text-muted-foreground">Certificates issued</div></div>
        </div>
      </Card>
      {vacancies.length > 0 && (
        <div>
          <SectionTitle title="Open vacancies" />
          <div className="grid gap-3 md:grid-cols-2">
            {vacancies.map((v) => (
              <Card key={v.id} className="gap-1 p-4">
                <div className="flex items-center gap-2 font-medium"><Briefcase className="size-4 text-teal" /> {v.title}</div>
                <div className="text-sm text-muted-foreground">{v.location} · {v.employmentType} · {v.salaryRange}</div>
              </Card>
            ))}
          </div>
        </div>
      )}
      <div>
        <SectionTitle title="Challenges" />
        {challenges.length === 0 ? (
          <EmptyState title="No open challenges" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {challenges.map((c, i) => <ChallengeCard key={c.id} challenge={c} company={company} applicants={applicants(c)} index={i} />)}
          </div>
        )}
      </div>
    </div>
  )
}
