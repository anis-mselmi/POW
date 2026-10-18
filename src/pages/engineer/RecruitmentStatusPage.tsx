import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Briefcase, CalendarDays, Check, MessageSquare, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap, useCurrentEngineer } from '@/hooks/use-session'
import { STAGE_LABEL, formatDateTime } from '@/lib/format'
import type { RecruitmentStage } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { InvitationBadge, StageBadge } from '@/components/shared/Pill'
import { StatusTimeline, StepProgress } from '@/components/shared/Timeline'

const PROGRESS: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired']

export default function RecruitmentStatusPage() {
  const engineer = useCurrentEngineer()
  const allRec = useAppStore((s) => s.recruitment)
  const allInv = useAppStore((s) => s.invitations)
  const vacancies = useAppStore((s) => s.vacancies)
  const respond = useAppStore((s) => s.respondToInvitation)
  const companies = useCompanyMap()
  const chMap = useChallengeMap()

  const records = useMemo(() => allRec.filter((r) => r.engineerId === engineer?.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [allRec, engineer])
  const invitations = useMemo(() => allInv.filter((i) => i.engineerId === engineer?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [allInv, engineer])

  const onRespond = (id: string, accept: boolean) => {
    const res = respond(id, accept)
    if (res.ok) toast.success(accept ? 'Invitation accepted' : 'Invitation declined', { description: accept ? 'Your recruitment status moved to Interview.' : 'The recruiter has been notified.' })
    else toast.error(res.error)
  }

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Recruitment" title="Invitations & recruitment progress" description="Track where you stand with each company. Status changes are made by company recruiters — never automatically from a quiz." />

      <section>
        <SectionTitle title="Interview invitations" />
        {invitations.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No interview invitations yet" description="Recruiters can invite you after reviewing your accepted contributions." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {invitations.map((i) => {
              const company = companies.get(i.companyId)
              const vacancy = vacancies.find((v) => v.id === i.vacancyId)
              return (
                <Card key={i.id} className="gap-4 p-5">
                  <div className="flex items-start gap-3">
                    <CompanyAvatar company={company} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{company?.name}</div>
                      <div className="text-sm text-muted-foreground">{vacancy?.title ?? 'Interview'}</div>
                    </div>
                    <InvitationBadge status={i.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="flex items-center gap-2"><CalendarDays className="size-4 text-muted-foreground" /> {formatDateTime(i.scheduledAt)}</div>
                    <div className="flex items-center gap-2 capitalize"><Video className="size-4 text-muted-foreground" /> {i.format}</div>
                  </div>
                  <p className="flex gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground"><MessageSquare className="mt-0.5 size-4 shrink-0" /> {i.message}</p>
                  <div className="text-xs text-muted-foreground">From {i.recruiterName}</div>
                  {i.status === 'pending' && (
                    <div className="flex gap-2">
                      <Button className="flex-1" onClick={() => onRespond(i.id, true)}><Check /> Accept invitation</Button>
                      <Button variant="outline" className="flex-1" onClick={() => onRespond(i.id, false)}><X /> Decline</Button>
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <SectionTitle title="Recruitment progress by company" />
        {records.length === 0 ? (
          <EmptyState icon={Briefcase} title="Not in any pipeline yet" description="Pass a quiz for a challenge with a hiring opportunity to become a qualified candidate." action={<Button asChild><Link to="/challenges">Browse hiring challenges</Link></Button>} />
        ) : (
          <div className="space-y-4">
            {records.map((r) => {
              const company = companies.get(r.companyId)
              const vacancy = vacancies.find((v) => v.id === r.vacancyId)
              const ch = r.challengeId ? chMap.get(r.challengeId) : undefined
              return (
                <Card key={r.id} className="gap-5 p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <CompanyAvatar company={company} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{company?.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {vacancy?.title ?? 'Talent pool'}{ch && <> · via <Link to={`/challenges/${ch.id}`} className="hover:underline">{ch.title}</Link></>}
                      </div>
                    </div>
                    <StageBadge stage={r.stage} />
                  </div>
                  {r.stage !== 'rejected' ? (
                    <StepProgress steps={PROGRESS} current={r.stage} labels={STAGE_LABEL} />
                  ) : (
                    <p className="text-sm text-muted-foreground">This application was closed by the company. {r.notes}</p>
                  )}
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Status history</summary>
                    <div className="mt-3"><StatusTimeline events={r.history} labels={STAGE_LABEL} /></div>
                  </details>
                </Card>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
