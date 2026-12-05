import { Link } from 'react-router-dom'
import { ArrowRight, Award, Bell, Briefcase, CalendarDays, FileQuestion, FolderGit2, Search, Send } from 'lucide-react'
import { useMe } from '@/api/session'
import { useEngineerProfile, useMyApplications } from '@/api/profile'
import { useMyCertificates } from '@/api/certificates'
import { useMyRecruitment } from '@/api/recruitment'
import { useNotifications } from '@/api/notifications'
import { useCachedMatches } from '@/api/challenges'
import { formatDate, formatDateTime, initials, timeAgo } from '@/lib/format'
import type { ApplicationStatus, InvitationStatus, SubmissionStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { ApplicationBadge, InvitationBadge, SubmissionBadge } from '@/components/shared/Pill'
import { MatchRing, SourceTag } from '@/components/shared/MatchScore'

const avatar = (name: string) => ({ name, initials: initials(name), color: '#17181b' })

const nextAction = (status: string, challengeId: number) => {
  if (status === 'applied') return { label: 'Take quiz', to: `/quiz/${challengeId}` }
  if (status === 'qualified' || status === 'submitted') return { label: 'Workspace', to: `/workspace/${challengeId}` }
  return { label: 'View', to: `/challenges/${challengeId}` }
}

export default function EngineerDashboard() {
  const me = useMe().data
  const profile = useEngineerProfile().data
  const apps = useMyApplications().data ?? []
  const certs = useMyCertificates().data ?? []
  const recruitment = useMyRecruitment().data
  const notifications = useNotifications()
  const cached = useCachedMatches()

  const active = apps.filter((a) => ['applied', 'qualified', 'submitted'].includes(a.status))
  const pendingQuiz = apps.filter((a) => a.status === 'applied')
  const contributions = apps.filter((a) => a.submission_status && !['accepted', 'rejected'].includes(a.submission_status))
  const invitations = (recruitment?.entries ?? []).flatMap((e) => e.invitations.map((i) => ({ ...i, company: e.company_name })))
  const pendingInv = invitations.filter((i) => i.status === 'pending')
  const unread = notifications.filter((n) => !n.read).length
  const applied = new Set(apps.map((a) => a.challenge_id))
  const recommended = cached?.status === 'ok' ? cached.items.filter((m) => m.eligible && !applied.has(m.challenge_id)).slice(0, 3) : []

  const checks = profile
    ? [
        { label: 'headline', done: !!profile.headline },
        { label: 'specialization', done: !!profile.specialization },
        { label: 'weekly hours', done: profile.availability_hours_per_week !== null && profile.availability_hours_per_week !== undefined },
        { label: 'interests', done: (profile.interests ?? []).length > 0 },
      ]
    : []
  const completion = checks.length ? Math.round((checks.filter((c) => c.done).length / checks.length) * 100) : 0

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={formatDate(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`Welcome back${me ? `, ${me.name.split(' ')[0]}` : ''}`}
        description="Here’s what’s happening with your challenges, contributions and opportunities."
        actions={
          <Button asChild>
            <Link to="/challenges">
              <Search /> Explore challenges
            </Link>
          </Button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard index={0} label="Active applications" value={active.length} icon={Send} to="#applications" tone="blue" />
        <KpiCard index={1} label="Pending quizzes" value={pendingQuiz.length} icon={FileQuestion} to="#quizzes" tone="amber" />
        <KpiCard index={2} label="Active contributions" value={contributions.length} icon={FolderGit2} to="#contributions" tone="violet" />
        <KpiCard index={3} label="Certificates" value={certs.length} icon={Award} to="/certificates" tone="teal" />
        <KpiCard index={4} label="Interview invites" value={pendingInv.length} icon={CalendarDays} to="/recruitment" tone="green" hint={pendingInv.length ? 'Awaiting your response' : undefined} />
        <KpiCard index={5} label="Unread notifications" value={unread} icon={Bell} to="/notifications" tone="rose" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="gap-4 p-5 lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Matching profile</h2>
            <span className="text-sm font-semibold tabular-nums">{completion}%</span>
          </div>
          <Progress value={completion} className="h-2" />
          {checks.some((c) => !c.done) ? (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {checks.filter((c) => !c.done).map((c) => (
                <li key={c.label}>• Add your {c.label}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Everything matching needs is filled in.</p>
          )}
          <div className="mt-auto flex gap-2">
            <Button asChild variant="outline" size="sm" className="flex-1">
              <Link to="/engineer/profile">Edit profile</Link>
            </Button>
            {me && (
              <Button asChild variant="ghost" size="sm" className="flex-1">
                <Link to={`/portfolio/${me.id}`}>View portfolio</Link>
              </Button>
            )}
          </div>
        </Card>
        <div className="lg:col-span-2">
          <SectionTitle title="Recommended for you" action={recommended[0] && <SourceTag source={recommended[0].ai_label === 'AI' ? 'ai' : 'rules'} demo={recommended[0].synthetic_demo} />} />
          <div className="grid gap-3">
            {recommended.map((m) => (
              <Link key={m.challenge_id} to={`/challenges/${m.challenge_id}`} className="group">
                <Card className="flex-row items-center gap-4 p-4 transition-colors group-hover:border-primary/40">
                  <CompanyAvatar company={avatar(m.company_name)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{m.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {m.company_name}
                      {m.reasons[0] && ` · ${m.reasons[0]}`}
                      {m.missing_skills.length > 0 && ` · missing ${m.missing_skills.join(', ')}`}
                    </div>
                  </div>
                  <MatchRing score={m.score} />
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Card>
              </Link>
            ))}
            {recommended.length === 0 && (
              <EmptyState
                title="See your best matches in the marketplace"
                description="The marketplace ranks open challenges for you, with the reasons and the skills you are missing."
                action={
                  <Button asChild variant="outline">
                    <Link to="/challenges">Open the marketplace</Link>
                  </Button>
                }
              />
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section id="applications" className="scroll-mt-20">
          <SectionTitle title="Active applications" action={<Link to="/challenges" className="text-xs text-primary hover:underline">Find more</Link>} />
          <Card className="gap-0 divide-y p-0">
            {active.length === 0 && <EmptyState title="No active applications" className="m-4" />}
            {active.map((a) => {
              const next = nextAction(a.status, a.challenge_id)
              return (
                <div key={a.challenge_id} className="flex items-center gap-3 p-4">
                  <CompanyAvatar company={avatar(a.company_name)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/challenges/${a.challenge_id}`} className="block truncate text-sm font-medium hover:underline">
                      {a.challenge_title}
                    </Link>
                    <div className="mt-0.5">
                      <ApplicationBadge status={a.status as ApplicationStatus} />
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to={next.to}>{next.label}</Link>
                  </Button>
                </div>
              )
            })}
          </Card>
        </section>
        <section id="quizzes" className="scroll-mt-20">
          <SectionTitle title="Pending qualification quizzes" />
          <Card className="gap-0 divide-y p-0">
            {pendingQuiz.length === 0 && <EmptyState icon={FileQuestion} title="No pending quizzes" description="Apply to a challenge to unlock its qualification quiz." className="m-4" />}
            {pendingQuiz.map((a) => (
              <div key={a.challenge_id} className="flex items-center gap-3 p-4">
                <div className="grid size-8 place-items-center rounded-md bg-amber-500/10 text-amber-600">
                  <FileQuestion className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{a.challenge_title}</div>
                  <div className="text-xs text-muted-foreground">Applied {timeAgo(a.applied_at)}</div>
                </div>
                <Button asChild size="sm">
                  <Link to={`/quiz/${a.challenge_id}`}>Start quiz</Link>
                </Button>
              </div>
            ))}
          </Card>
        </section>
        <section id="contributions" className="scroll-mt-20">
          <SectionTitle title="Active technical contributions" />
          <Card className="gap-0 divide-y p-0">
            {contributions.length === 0 && <EmptyState icon={FolderGit2} title="No active contributions" className="m-4" />}
            {contributions.map((a) => (
              <Link key={a.challenge_id} to={`/workspace/${a.challenge_id}`} className="flex items-center gap-3 p-4 hover:bg-accent/50">
                <div className="min-w-0 flex-1 truncate text-sm font-medium">{a.challenge_title}</div>
                <SubmissionBadge status={a.submission_status as SubmissionStatus} />
              </Link>
            ))}
          </Card>
        </section>
        <section>
          <SectionTitle title="Interview invitations" action={<Link to="/recruitment" className="text-xs text-primary hover:underline">Recruitment status</Link>} />
          <Card className="gap-0 divide-y p-0">
            {invitations.length === 0 && <EmptyState icon={Briefcase} title="No invitations yet" description="Accepted contributions are visible to company recruiters." className="m-4" />}
            {invitations.map((i) => (
              <Link key={i.id} to="/recruitment" className="flex items-center gap-3 p-4 hover:bg-accent/50">
                <CompanyAvatar company={avatar(i.company)} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{i.company}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(i.scheduled_at)} · {i.format}
                  </div>
                </div>
                <InvitationBadge status={i.status as InvitationStatus} />
              </Link>
            ))}
          </Card>
        </section>
      </div>

      <section>
        <SectionTitle title="Verified certificates" action={<Link to="/certificates" className="text-xs text-primary hover:underline">View all</Link>} />
        <Card className="gap-0 divide-y p-0">
          {certs.length === 0 && <EmptyState icon={Award} title="No certificates yet" description="Complete a challenge and get your contribution accepted to earn one." className="m-4" />}
          {certs.slice(0, 4).map((c) => (
            <Link key={c.public_id} to={`/certificates/${c.public_id}`} className="flex items-center gap-3 p-4 hover:bg-accent/50">
              <Award className="size-4 text-teal" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.challenge_title}</div>
                <div className="text-xs text-muted-foreground">
                  {c.company_name} · {formatDate(c.issued_at)}
                </div>
              </div>
              <span className="font-mono text-xs text-muted-foreground">{c.public_id}</span>
            </Link>
          ))}
        </Card>
      </section>
    </div>
  )
}
