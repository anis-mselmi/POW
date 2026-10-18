import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, CalendarDays, CheckCircle2, Handshake, KanbanSquare, Star, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useCompanyMap, useMyCompany } from '@/hooks/use-session'
import { RECRUITMENT_STAGES } from '@/lib/workflow'
import { STAGE_LABEL, formatDateTime } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { InvitationBadge, StageBadge } from '@/components/shared/Pill'
import { AiCandidates } from './AiCandidates'

const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--popover-foreground)' }

export default function RecruiterDashboard() {
  const company = useMyCompany()
  const recruitment = useAppStore((s) => s.recruitment)
  const invitations = useAppStore((s) => s.invitations)
  const engineers = useAppStore((s) => s.engineers)
  const submissions = useAppStore((s) => s.submissions)
  const certificates = useAppStore((s) => s.certificates)
  const addToPipeline = useAppStore((s) => s.addToPipeline)
  const companies = useCompanyMap()

  const d = useMemo(() => {
    const mine = recruitment.filter((r) => r.companyId === company?.id)
    const inPipeline = new Set(mine.map((r) => r.engineerId))
    const talent = engineers
      .map((e) => ({ e, accepted: submissions.filter((s) => s.engineerId === e.id && s.status === 'accepted').length, certs: certificates.filter((c) => c.engineerId === e.id) }))
      .filter((x) => x.accepted > 0 && !inPipeline.has(x.e.id))
    return {
      mine,
      byStage: RECRUITMENT_STAGES.map((s) => ({ stage: STAGE_LABEL[s], count: mine.filter((r) => r.stage === s).length })),
      ready: mine.filter((r) => r.stage === 'challenge-completed'),
      recommended: mine.filter((r) => /recommends/i.test(r.notes) && ['qualified', 'challenge-completed'].includes(r.stage)),
      invites: invitations.filter((i) => i.companyId === company?.id).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
      talent,
    }
  }, [recruitment, invitations, engineers, submissions, certificates, company])

  const count = (s: string) => d.mine.filter((r) => r.stage === s).length

  return (
    <div className="space-y-8">
      <PageHeader eyebrow={company?.name} title="Recruiter dashboard" description="Hire from verified, company-reviewed work." actions={<Button asChild><Link to="/recruiter/pipeline"><KanbanSquare /> Open pipeline</Link></Button>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard index={0} label="In pipeline" value={d.mine.length} icon={Users} to="/recruiter/pipeline" tone="blue" />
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
          <SectionTitle title="Upcoming interviews" />
          <Card className="gap-0 divide-y p-0">
            {d.invites.length === 0 && <EmptyState icon={CalendarDays} title="No interviews scheduled" className="m-4" />}
            {d.invites.map((i) => {
              const e = engineers.find((x) => x.id === i.engineerId)
              return (
                <div key={i.id} className="flex items-center gap-3 p-4">
                  <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e?.fullName}</div>
                    <div className="text-xs text-muted-foreground">{formatDateTime(i.scheduledAt)} · {i.format}</div>
                  </div>
                  <InvitationBadge status={i.status} />
                </div>
              )
            })}
          </Card>
        </section>
      </div>

      {company && <AiCandidates companyId={company.id} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="Recommended by your reviewers" />
          <Card className="gap-0 divide-y p-0">
            {d.recommended.length === 0 && <EmptyState icon={Star} title="No pending recommendations" description="When a reviewer recommends an engineer, they appear here." className="m-4" />}
            {d.recommended.map((r) => {
              const e = engineers.find((x) => x.id === r.engineerId)
              return (
                <Link key={r.id} to="/recruiter/pipeline" className="flex items-center gap-3 p-4 hover:bg-accent/50">
                  <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e?.fullName}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.notes.split('\n').pop()}</div>
                  </div>
                  <StageBadge stage={r.stage} />
                </Link>
              )
            })}
          </Card>
        </section>
        <section>
          <SectionTitle title="Talent pool" action={<span className="text-xs text-muted-foreground">Engineers with accepted work elsewhere</span>} />
          <Card className="gap-0 divide-y p-0">
            {d.talent.length === 0 && <EmptyState icon={Users} title="Everyone with verified work is already in your pipeline" className="m-4" />}
            {d.talent.map(({ e, accepted, certs }) => (
              <div key={e.id} className="flex items-center gap-3 p-4">
                <UserAvatar name={e.fullName} color={e.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link to={`/portfolio/${e.id}`} className="block truncate text-sm font-medium hover:underline">{e.fullName}</Link>
                  <div className="truncate text-xs text-muted-foreground">
                    {accepted} accepted · {certs.map((c) => companies.get(c.companyId)?.name).join(', ') || 'no certificates'}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => { const r = addToPipeline(e.id); if (r.ok) toast.success(`${e.fullName} shortlisted`); else toast.error(r.error) }}>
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
