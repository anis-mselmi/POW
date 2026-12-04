import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarDays, ClipboardList, FileQuestion, FilePlus2, FolderOpen, Inbox, Loader2, Send, ShieldAlert, Users } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useCompanyOverview, useOwnChallenges } from '@/api/company'
import { timeAgo } from '@/lib/format'
import type { ChallengeStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LiveVerificationBadge, UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { ChallengeStatusBadge } from '@/components/shared/Pill'

const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--popover-foreground)' }

export default function CompanyDashboard() {
  const overview = useCompanyOverview()
  const challenges = useOwnChallenges()
  const verification = useQuery({ queryKey: ['company', 'verification'], queryFn: async () => unwrap(await api.GET('/api/company/verification')) })
  const d = overview.data
  const status = verification.data?.company?.status as Parameters<typeof LiveVerificationBadge>[0]['status'] | undefined

  if (overview.isPending) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading dashboard">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!d) {
    return <EmptyState title="Company details needed" description={overview.error?.message ?? 'Save your company details to start publishing challenges.'} action={<Button asChild><Link to="/company/verification">Company details</Link></Button>} />
  }
  const mine = challenges.data ?? []
  const perChallenge = d.per_challenge.map((c) => ({ name: c.title.length > 28 ? `${c.title.slice(0, 26)}…` : c.title, applicants: c.applicants }))

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={<span className="flex items-center gap-1.5">{d.company_name} {status && <LiveVerificationBadge status={status} />}</span>}
        title="Company dashboard"
        description="Monitor challenges, qualified candidates and submissions awaiting review."
        actions={<Button asChild><Link to="/company/challenges/new"><FilePlus2 /> Create challenge</Link></Button>}
      />
      {status && status !== 'VERIFIED' && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 size-4" /> Your company is not verified yet. A platform admin reviews the evidence you submit on the{' '}
          <Link to="/company/verification" className="font-medium underline underline-offset-2">verification page</Link>.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard index={0} label="Published challenges" value={d.published} icon={FolderOpen} to="/company/challenges" tone="blue" hint={`${Math.max(0, mine.length - d.published)} drafts or archived`} />
        <KpiCard index={1} label="Active applications" value={d.active_applications} icon={Send} tone="violet" />
        <KpiCard index={2} label="Pending qualifications" value={d.pending_qualification} icon={FileQuestion} tone="amber" />
        <KpiCard index={3} label="Submitted solutions" value={d.in_review} icon={Inbox} tone="teal" />
        <KpiCard index={4} label="Review queue" value={d.review_queue} icon={ClipboardList} tone="rose" hint="Awaiting a reviewer" />
        <KpiCard index={5} label="Shortlisted engineers" value={d.shortlisted} icon={Users} to="/recruiter/pipeline" tone="violet" />
        <KpiCard index={6} label="Interview invitations" value={d.open_invitations} icon={CalendarDays} to="/recruiter/pipeline" tone="blue" />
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
          {perChallenge.length === 0 ? (
            <EmptyState title="No published challenges" />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perChallenge} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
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
          <SectionTitle title="Your challenges" action={<Link to="/company/challenges" className="text-xs text-primary hover:underline">Manage</Link>} />
          <Card className="gap-0 divide-y p-0">
            {mine.length === 0 && <EmptyState icon={FolderOpen} title="No challenges yet" className="m-4" />}
            {mine.slice(0, 6).map((c) => (
              <div key={c.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <Link to={`/challenges/${c.id}`} className="block truncate text-sm font-medium hover:underline">{c.title}</Link>
                  <div className="text-xs text-muted-foreground">{c.applicants} applicants · {c.submissions} submissions</div>
                </div>
                <ChallengeStatusBadge status={c.status as ChallengeStatus} />
              </div>
            ))}
          </Card>
        </section>
        <section>
          <SectionTitle title="Recent activity" />
          <Card className="gap-0 divide-y p-0">
            {d.activity.length === 0 && <EmptyState title="No activity yet" className="m-4" />}
            {d.activity.map((a, i) => (
              <div key={i} className="flex items-center gap-3 p-4 text-sm">
                <UserAvatar name={a.engineer_name} size="xs" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{a.engineer_name}</span> <span className="text-muted-foreground">{a.text}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(a.at)}</span>
              </div>
            ))}
          </Card>
        </section>
      </div>
    </div>
  )
}
