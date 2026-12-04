import { Link } from 'react-router-dom'
import { Briefcase, CalendarDays, Check, Loader2, MessageSquare, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { toStageHistory, useMyRecruitment, useRespondInvitation } from '@/api/recruitment'
import { STAGE_LABEL, formatDateTime, initials } from '@/lib/format'
import type { InvitationStatus, RecruitmentStage } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { InvitationBadge, StageBadge } from '@/components/shared/Pill'
import { StatusTimeline, StepProgress } from '@/components/shared/Timeline'

const PROGRESS: RecruitmentStage[] = ['qualified', 'challenge-completed', 'shortlisted', 'interview', 'offer', 'hired']

const avatar = (name: string) => ({ name, initials: initials(name), color: '#17181b' })

export default function RecruitmentStatusPage() {
  const query = useMyRecruitment()
  const respond = useRespondInvitation()
  const entries = [...(query.data?.entries ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const invitations = entries
    .flatMap((e) => e.invitations.map((i) => ({ ...i, company: e.company_name })))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  const onRespond = (id: number, accept: boolean) =>
    respond.mutate(
      { id, accept },
      {
        onSuccess: () => toast.success(accept ? 'Invitation accepted' : 'Invitation declined', { description: accept ? 'Your recruitment status moved to Interview.' : 'The recruiter has been notified.' }),
        onError: (e) => toast.error(e.message),
      },
    )

  if (query.isPending) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading recruitment">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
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
            {invitations.map((i) => (
              <Card key={i.id} className="gap-4 p-5">
                <div className="flex items-start gap-3">
                  <CompanyAvatar company={avatar(i.company)} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{i.company}</div>
                    <div className="text-sm text-muted-foreground">Interview</div>
                  </div>
                  <InvitationBadge status={i.status as InvitationStatus} />
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="size-4 text-muted-foreground" /> {formatDateTime(i.scheduled_at)}
                  </div>
                  <div className="flex items-center gap-2 capitalize">
                    <Video className="size-4 text-muted-foreground" /> {i.format}
                  </div>
                </div>
                {i.message && (
                  <p className="flex gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                    <MessageSquare className="mt-0.5 size-4 shrink-0" /> {i.message}
                  </p>
                )}
                <div className="text-xs text-muted-foreground">From {i.recruiter_name}</div>
                {i.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button className="flex-1" onClick={() => onRespond(i.id, true)} disabled={respond.isPending}>
                      <Check /> Accept invitation
                    </Button>
                    <Button variant="outline" className="flex-1" onClick={() => onRespond(i.id, false)} disabled={respond.isPending}>
                      <X /> Decline
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle title="Recruitment progress by company" />
        {entries.length === 0 ? (
          <EmptyState icon={Briefcase} title="Not in any pipeline yet" description="Pass a quiz for a challenge with a hiring opportunity to become a qualified candidate." action={<Button asChild><Link to="/challenges">Browse hiring challenges</Link></Button>} />
        ) : (
          <div className="space-y-4">
            {entries.map((r) => (
              <Card key={r.id} className="gap-5 p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <CompanyAvatar company={avatar(r.company_name)} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{r.company_name}</div>
                    <div className="text-sm text-muted-foreground">
                      {r.challenge_title && r.challenge_id ? (
                        <>
                          via{' '}
                          <Link to={`/challenges/${r.challenge_id}`} className="hover:underline">
                            {r.challenge_title}
                          </Link>
                        </>
                      ) : (
                        'Talent pool'
                      )}
                    </div>
                  </div>
                  <StageBadge stage={r.stage as RecruitmentStage} />
                </div>
                {r.stage !== 'rejected' ? (
                  <StepProgress steps={PROGRESS} current={r.stage as RecruitmentStage} labels={STAGE_LABEL} />
                ) : (
                  <p className="text-sm text-muted-foreground">This application was closed by the company.</p>
                )}
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Status history</summary>
                  <div className="mt-3">
                    <StatusTimeline events={toStageHistory(r.history)} labels={STAGE_LABEL} />
                  </div>
                </details>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
