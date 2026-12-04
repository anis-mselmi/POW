import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, CalendarDays, CheckCircle2, Handshake, KanbanSquare, Star, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useAddFromTalent, usePipeline, useRecruitingCompanies, useTalent } from '@/api/recruitment'
import { RECRUITMENT_STAGES } from '@/lib/workflow'
import { STAGE_LABEL, formatDateTime } from '@/lib/format'
import type { InvitationStatus, RecruitmentStage } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { InvitationBadge, StageBadge } from '@/components/shared/Pill'
import { AiCandidates } from './AiCandidates'

const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--popover-foreground)' }

export default function RecruiterDashboard() {
  const pipeline = usePipeline()
  const talent = useTalent()
  const companies = useRecruitingCompanies()
  const add = useAddFromTalent()
  const mine = useMemo(() => pipeline.data ?? [], [pipeline.data])

  const d = useMemo(
    () => ({
      byStage: RECRUITMENT_STAGES.map((s) => ({ stage: STAGE_LABEL[s], count: mine.filter((r) => r.stage === s).length })),
      ready: mine.filter((r) => r.stage === 'challenge-completed'),
      recommended: mine.filter((r) => r.recommended && ['qualified', 'challenge-completed'].includes(r.stage)),
      invites: mine
        .flatMap((r) => r.invitations.map((i) => ({ ...i, engineer: r.engineer_name })))
        .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
    }),
    [mine],
  )
  const count = (s: string) => mine.filter((r) => r.stage === s).length
  const shortlist = (engineerId: number, name: string) =>
    add.mutate(engineerId, { onSuccess: () => toast.success(`${name} shortlisted`), onError: (e) => toast.error(e.message) })

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={(companies.data ?? []).map((c) => c.name).join(', ')}
        title="Recruiter dashboard"
        description="Hire from verified, company-reviewed work."
        actions={<Button asChild><Link to="/recruiter/pipeline"><KanbanSquare /> Open pipeline</Link></Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard index={0} label="In pipeline" value={mine.length} icon={Users} to="/recruiter/pipeline" tone="blue" />
        <KpiCard index={1} label="Ready to shortlist" value={d.ready.length} icon={CheckCircle2} to="/recruiter/pipeline" tone="violet" hint="Challenge completed" />
        <KpiCard index={2} label="Shortlisted" value={count('shortlisted')} icon={Star} tone="amber" />
        <KpiCard index={3} label="Interviews" value={count('interview')} icon={CalendarDays} tone="teal" />
        <KpiCard index={4} label="Offers" value={count('offer')} icon={Handshake} tone="rose" />
        <KpiCard index={5} label="Hired" value={count('hired')} icon={Award} tone="green" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="gap-3 p-5">
          <SectionTitle title="Candidates by stage" className="mb-0" />
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.byStage} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="stage" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--muted)' }} />
                <Bar dataKey="count" name="Candidates" fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <section>
          <SectionTitle title="Interviews" />
          <Card className="gap-0 divide-y p-0">
            {d.invites.length === 0 && <EmptyState icon={CalendarDays} title="No interviews scheduled" className="m-4" />}
            {d.invites.map((i) => (
              <div key={i.id} className="flex items-center gap-3 p-4">
                <UserAvatar name={i.engineer} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{i.engineer}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(i.scheduled_at)} · {i.format}
                  </div>
                </div>
                <InvitationBadge status={i.status as InvitationStatus} />
              </div>
            ))}
          </Card>
        </section>
      </div>

      {companies.data && companies.data.length > 0 && <AiCandidates companyIds={companies.data.map((c) => c.id)} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="Recommended by your reviewers" />
          <Card className="gap-0 divide-y p-0">
            {d.recommended.length === 0 && <EmptyState icon={Star} title="No pending recommendations" description="When a reviewer recommends an engineer, they appear here." className="m-4" />}
            {d.recommended.map((r) => (
              <Link key={r.id} to="/recruiter/pipeline" className="flex items-center gap-3 p-4 hover:bg-accent/50">
                <UserAvatar name={r.engineer_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.engineer_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{r.challenge_title ?? 'Talent pool'}</div>
                </div>
                <StageBadge stage={r.stage as RecruitmentStage} />
              </Link>
            ))}
          </Card>
        </section>
        <section>
          <SectionTitle title="Talent pool" action={<span className="text-xs text-muted-foreground">Engineers with accepted work, not in your pipeline</span>} />
          <Card className="gap-0 divide-y p-0">
            {(talent.data ?? []).length === 0 && <EmptyState icon={Users} title="Everyone with verified work is already in your pipeline" className="m-4" />}
            {(talent.data ?? []).map((t) => (
              <div key={t.engineer_id} className="flex items-center gap-3 p-4">
                <UserAvatar name={t.engineer_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{t.engineer_name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {t.accepted} accepted · {t.certificate_companies.join(', ') || 'no certificates'}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => shortlist(t.engineer_id, t.engineer_name)} disabled={add.isPending}>
                  <UserPlus /> Shortlist
                </Button>
              </div>
            ))}
          </Card>
        </section>
      </div>
    </div>
  )
}
