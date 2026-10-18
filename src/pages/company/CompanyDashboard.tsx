import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Briefcase, CalendarDays, ClipboardList, FileQuestion, FilePlus2, FolderOpen, Inbox, Send, ShieldAlert, Users } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useEngineerMap, useMyCompany } from '@/hooks/use-session'
import { SUBMISSION_LABEL, timeAgo } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { UserAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'

const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--popover-foreground)' }

export default function CompanyDashboard() {
  const company = useMyCompany()
  const challenges = useAppStore((s) => s.challenges)
  const applications = useAppStore((s) => s.applications)
  const submissions = useAppStore((s) => s.submissions)
  const certificates = useAppStore((s) => s.certificates)
  const vacancies = useAppStore((s) => s.vacancies)
  const recruitment = useAppStore((s) => s.recruitment)
  const invitations = useAppStore((s) => s.invitations)
  const engineers = useEngineerMap()

  const d = useMemo(() => {
    if (!company) return undefined
    const mine = challenges.filter((c) => c.companyId === company.id)
    const ids = new Set(mine.map((c) => c.id))
    const apps = applications.filter((a) => ids.has(a.challengeId))
    const subs = submissions.filter((s) => ids.has(s.challengeId))
    const certs = certificates.filter((c) => c.companyId === company.id)
    const funnel = [
      { stage: 'Applied', value: apps.length },
      { stage: 'Qualified', value: apps.filter((a) => a.status !== 'applied').length },
      { stage: 'Submitted', value: subs.filter((s) => s.status !== 'draft').length },
      { stage: 'Accepted', value: subs.filter((s) => s.status === 'accepted').length },
      { stage: 'Certified', value: certs.length },
    ]
    const perChallenge = mine
      .filter((c) => c.status === 'published')
      .map((c) => ({ name: c.title.length > 28 ? `${c.title.slice(0, 26)}…` : c.title, applicants: c.baseApplicants + apps.filter((a) => a.challengeId === c.id).length }))
      .sort((a, b) => b.applicants - a.applicants)
    const activity = [
      ...apps.map((a) => ({ at: a.appliedAt, who: a.engineerId, text: `applied to ${mine.find((c) => c.id === a.challengeId)?.title}` })),
      ...subs.flatMap((s) => s.history.filter((h) => h.status !== 'draft').map((h) => ({ at: h.at, who: s.engineerId, text: `${SUBMISSION_LABEL[h.status].toLowerCase()} · ${mine.find((c) => c.id === s.challengeId)?.title}` }))),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 8)
    return {
      mine,
      published: mine.filter((c) => c.status === 'published'),
      activeApps: apps.filter((a) => ['applied', 'qualified', 'submitted'].includes(a.status)),
      pendingQual: apps.filter((a) => a.status === 'applied'),
      submitted: subs.filter((s) => s.status === 'submitted' || s.status === 'under-review'),
      queue: subs.filter((s) => s.status === 'submitted'),
      vacancies: vacancies.filter((v) => v.companyId === company.id && v.open),
      shortlisted: recruitment.filter((r) => r.companyId === company.id && r.stage === 'shortlisted'),
      invites: invitations.filter((i) => i.companyId === company.id && i.status !== 'declined'),
      funnel,
      perChallenge,
      activity,
    }
  }, [company, challenges, applications, submissions, certificates, vacancies, recruitment, invitations])

  if (!company || !d) return null

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={<span className="flex items-center gap-1.5">{company.name} <VerificationBadge status={company.verification} showLabel /></span>}
        title="Company dashboard"
        description="Monitor challenges, qualified candidates and submissions awaiting review."
        actions={<Button asChild><Link to="/company/challenges/new"><FilePlus2 /> Create challenge</Link></Button>}
      />
      {company.verification !== 'verified' && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 size-4" /> Your company verification is <strong className="mx-1">{company.verification}</strong>. A platform admin reviews verification requests (simulated).
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard index={0} label="Published challenges" value={d.published.length} icon={FolderOpen} to="/company/challenges" tone="blue" hint={`${d.mine.length - d.published.length} drafts or archived`} />
        <KpiCard index={1} label="Active applications" value={d.activeApps.length} icon={Send} tone="violet" />
        <KpiCard index={2} label="Pending qualifications" value={d.pendingQual.length} icon={FileQuestion} tone="amber" />
        <KpiCard index={3} label="Submitted solutions" value={d.submitted.length} icon={Inbox} tone="teal" />
        <KpiCard index={4} label="Review queue" value={d.queue.length} icon={ClipboardList} tone="rose" hint="Awaiting a reviewer" />
        <KpiCard index={5} label="Open vacancies" value={d.vacancies.length} icon={Briefcase} tone="green" />
        <KpiCard index={6} label="Shortlisted engineers" value={d.shortlisted.length} icon={Users} to="/recruiter/pipeline" tone="violet" />
        <KpiCard index={7} label="Interview invitations" value={d.invites.length} icon={CalendarDays} to="/recruiter/pipeline" tone="blue" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="gap-3 p-5">
          <SectionTitle title="Candidate funnel" className="mb-0" />
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.funnel} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="stage" tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--muted)' }} />
                <Bar dataKey="value" name="Candidates" radius={[6, 6, 0, 0]}>
                  {d.funnel.map((_, i) => <Cell key={i} fill={`var(--chart-${(i % 2) + 1})`} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="gap-3 p-5">
          <SectionTitle title="Applicants per challenge" className="mb-0" />
          {d.perChallenge.length === 0 ? (
            <EmptyState title="No published challenges" />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.perChallenge} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={170} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--muted)' }} />
                  <Bar dataKey="applicants" fill="var(--chart-1)" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="Submitted solutions" action={<span className="text-xs text-muted-foreground">Reviewed by your company reviewers</span>} />
          <Card className="gap-0 divide-y p-0">
            {d.submitted.length === 0 && <EmptyState icon={Inbox} title="No solutions awaiting review" className="m-4" />}
            {d.submitted.map((s) => {
              const e = engineers.get(s.engineerId)
              return (
                <div key={s.id} className="flex items-center gap-3 p-4">
                  <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e?.fullName}</div>
                    <div className="truncate text-xs text-muted-foreground">{d.mine.find((c) => c.id === s.challengeId)?.title}</div>
                  </div>
                  <SubmissionBadge status={s.status} />
                </div>
              )
            })}
          </Card>
        </section>
        <section>
          <SectionTitle title="Recent activity" />
          <Card className="gap-0 divide-y p-0">
            {d.activity.length === 0 && <EmptyState title="No activity yet" className="m-4" />}
            {d.activity.map((a, i) => {
              const e = engineers.get(a.who)
              return (
                <div key={i} className="flex items-center gap-3 p-4 text-sm">
                  <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="xs" />
                  <span className="min-w-0 flex-1 truncate"><span className="font-medium">{e?.fullName}</span> <span className="text-muted-foreground">{a.text}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(a.at)}</span>
                </div>
              )
            })}
          </Card>
        </section>
      </div>
    </div>
  )
}
