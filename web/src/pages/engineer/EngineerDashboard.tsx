import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Award, Bell, Briefcase, CalendarDays, FileQuestion, FolderGit2, Search, Send } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap, useCurrentEngineer, useMyNotifications } from '@/hooks/use-session'
import { demonstratedSkills, useMatches } from '@/services/matching'
import { profileCompletion } from '@/lib/profile'
import { formatDate, formatDateTime, timeAgo } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { ApplicationBadge, InvitationBadge, SubmissionBadge } from '@/components/shared/Pill'
import { MatchPending, MatchRing, SourceTag } from '@/components/shared/MatchScore'

const NONE: never[] = []
const NONE_S: string[] = []

export default function EngineerDashboard() {
  const engineer = useCurrentEngineer()
  const challenges = useAppStore((s) => s.challenges)
  const allApps = useAppStore((s) => s.applications)
  const allSubs = useAppStore((s) => s.submissions)
  const allCerts = useAppStore((s) => s.certificates)
  const allInv = useAppStore((s) => s.invitations)
  const companies = useCompanyMap()
  const chMap = useChallengeMap()
  const notifications = useMyNotifications()

  const data = useMemo(() => {
    if (!engineer) return undefined
    const apps = allApps.filter((a) => a.engineerId === engineer.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    const appliedIds = new Set(apps.map((a) => a.challengeId))
    const subs = allSubs.filter((s) => s.engineerId === engineer.id)
    return {
      apps,
      active: apps.filter((a) => ['applied', 'qualified', 'submitted'].includes(a.status)),
      pendingQuiz: apps.filter((a) => a.status === 'applied'),
      contributions: subs.filter((s) => !['accepted', 'rejected'].includes(s.status)),
      certs: allCerts.filter((c) => c.engineerId === engineer.id),
      invitations: allInv.filter((i) => i.engineerId === engineer.id),
      candidates: challenges.filter((c) => c.status === 'published' && !appliedIds.has(c.id)),
      demonstrated: demonstratedSkills(engineer.id, allSubs, challenges),
      completion: profileCompletion(engineer),
    }
  }, [engineer, allApps, allSubs, allCerts, allInv, challenges])

  const { set: matchSet, loading: matchLoading } = useMatches(engineer, data?.candidates ?? NONE, data?.demonstrated ?? NONE_S)
  const recommended = useMemo(() => {
    if (!data || !matchSet) return []
    return data.candidates
      .map((c) => ({ challenge: c, match: matchSet.matches.get(c.id)! }))
      .filter((x) => x.match?.eligible)
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, 3)
  }, [data, matchSet])

  if (!engineer || !data) return null
  const pendingInv = data.invitations.filter((i) => i.status === 'pending')
  const unread = notifications.filter((n) => !n.read).length

  const nextAction = (status: string, challengeId: string) => {
    if (status === 'applied') return { label: 'Take quiz', to: `/quiz/${challengeId}` }
    if (status === 'qualified' || status === 'submitted') return { label: 'Workspace', to: `/workspace/${challengeId}` }
    return { label: 'View', to: `/challenges/${challengeId}` }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={formatDate(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`Welcome back, ${engineer.fullName.split(' ')[0]}`}
        description="Here’s what’s happening with your challenges, contributions and opportunities."
        actions={
          <Button asChild>
            <Link to="/challenges"><Search /> Explore challenges</Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard index={0} label="Active applications" value={data.active.length} icon={Send} to="#applications" tone="blue" />
        <KpiCard index={1} label="Pending quizzes" value={data.pendingQuiz.length} icon={FileQuestion} to="#quizzes" tone="amber" />
        <KpiCard index={2} label="Active contributions" value={data.contributions.length} icon={FolderGit2} to="#contributions" tone="violet" />
        <KpiCard index={3} label="Certificates" value={data.certs.length} icon={Award} to="/certificates" tone="teal" />
        <KpiCard index={4} label="Interview invites" value={pendingInv.length} icon={CalendarDays} to="/recruitment" tone="green" hint={pendingInv.length ? 'Awaiting your response' : undefined} />
        <KpiCard index={5} label="Unread notifications" value={unread} icon={Bell} to="/notifications" tone="rose" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="gap-4 p-5 lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Profile completion</h2>
            <span className="text-sm font-semibold tabular-nums">{data.completion.pct}%</span>
          </div>
          <Progress value={data.completion.pct} className="h-2" />
          {data.completion.missing.length > 0 ? (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {data.completion.missing.slice(0, 4).map((m) => <li key={m}>• Add {m.toLowerCase()}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Your profile is complete. Recruiters see a full picture of your work.</p>
          )}
          <div className="mt-auto flex gap-2">
            <Button asChild variant="outline" size="sm" className="flex-1"><Link to="/engineer/profile">Edit profile</Link></Button>
            <Button asChild variant="ghost" size="sm" className="flex-1"><Link to={`/portfolio/${engineer.id}`}>View portfolio</Link></Button>
          </div>
        </Card>

        <div className="lg:col-span-2">
          <SectionTitle
            title="Recommended for you"
            action={matchSet ? <SourceTag source={matchSet.source} model={matchSet.model} reason={matchSet.fallbackReason} /> : undefined}
          />
          <div className="grid gap-3">
            {matchLoading && [0, 1, 2].map((i) => (
              <Card key={i} className="flex-row items-center gap-4 p-4">
                <div className="h-8 w-8 animate-pulse rounded-[4px] bg-muted" />
                <div className="flex-1 space-y-2"><div className="h-3 w-2/3 animate-pulse bg-muted" /><div className="h-2.5 w-1/2 animate-pulse bg-muted" /></div>
                <MatchPending />
              </Card>
            ))}
            {matchSet?.source === 'rules' && matchSet.fallbackReason && matchSet.fallbackReason !== 'Demo mode' && (
              <p className="border-l-[3px] border-warning pl-3 text-xs text-warning">AI matching unavailable ({matchSet.fallbackReason}). Showing rule-based scores.</p>
            )}
            {recommended.map(({ challenge: c, match }) => (
              <Link key={c.id} to={`/challenges/${c.id}`} className="group">
                <Card className="flex-row items-center gap-4 p-4 transition-colors group-hover:border-primary/40">
                  <CompanyAvatar company={companies.get(c.companyId)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{c.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {companies.get(c.companyId)?.name} · relevant: {match.matched.slice(0, 4).join(', ') || '—'}
                      {match.missing.length > 0 && ` · missing ${match.missing.join(', ')}`}
                    </div>
                  </div>
                  <MatchRing score={match.score} />
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Card>
              </Link>
            ))}
            {!matchLoading && recommended.length === 0 && <EmptyState title="You’ve applied to everything!" description="New challenges will show up here." />}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section id="applications" className="scroll-mt-20">
          <SectionTitle title="Active applications" action={<Link to="/challenges" className="text-xs text-primary hover:underline">Find more</Link>} />
          <Card className="gap-0 divide-y p-0">
            {data.active.length === 0 && <EmptyState title="No active applications" className="m-4" />}
            {data.active.map((a) => {
              const c = chMap.get(a.challengeId)
              const next = nextAction(a.status, a.challengeId)
              return (
                <div key={a.id} className="flex items-center gap-3 p-4">
                  <CompanyAvatar company={companies.get(c?.companyId ?? '')} size="sm" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/challenges/${a.challengeId}`} className="block truncate text-sm font-medium hover:underline">{c?.title}</Link>
                    <div className="mt-0.5"><ApplicationBadge status={a.status} /></div>
                  </div>
                  <Button asChild size="sm" variant="outline"><Link to={next.to}>{next.label}</Link></Button>
                </div>
              )
            })}
          </Card>
        </section>

        <section id="quizzes" className="scroll-mt-20">
          <SectionTitle title="Pending qualification quizzes" />
          <Card className="gap-0 divide-y p-0">
            {data.pendingQuiz.length === 0 && <EmptyState icon={FileQuestion} title="No pending quizzes" description="Apply to a challenge to unlock its qualification quiz." className="m-4" />}
            {data.pendingQuiz.map((a) => {
              const c = chMap.get(a.challengeId)
              return (
                <div key={a.id} className="flex items-center gap-3 p-4">
                  <div className="grid size-8 place-items-center rounded-md bg-amber-500/10 text-amber-600"><FileQuestion className="size-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c?.title}</div>
                    <div className="text-xs text-muted-foreground">Applied {timeAgo(a.appliedAt)}</div>
                  </div>
                  <Button asChild size="sm"><Link to={`/quiz/${a.challengeId}`}>Start quiz</Link></Button>
                </div>
              )
            })}
          </Card>
        </section>

        <section id="contributions" className="scroll-mt-20">
          <SectionTitle title="Active technical contributions" />
          <Card className="gap-0 divide-y p-0">
            {data.contributions.length === 0 && <EmptyState icon={FolderGit2} title="No active contributions" className="m-4" />}
            {data.contributions.map((s) => {
              const c = chMap.get(s.challengeId)
              const pct = c ? Math.round((s.milestonesDone.length / c.milestones.length) * 100) : 0
              return (
                <Link key={s.id} to={`/workspace/${s.challengeId}`} className="flex items-center gap-3 p-4 hover:bg-accent/50">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c?.title}</div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Progress value={pct} className="h-1 w-24" />
                      <span className="text-xs text-muted-foreground">{pct}% milestones</span>
                    </div>
                  </div>
                  <SubmissionBadge status={s.status} />
                </Link>
              )
            })}
          </Card>
        </section>

        <section>
          <SectionTitle title="Interview invitations" action={<Link to="/recruitment" className="text-xs text-primary hover:underline">Recruitment status</Link>} />
          <Card className="gap-0 divide-y p-0">
            {data.invitations.length === 0 && <EmptyState icon={Briefcase} title="No invitations yet" description="Accepted contributions are visible to company recruiters." className="m-4" />}
            {data.invitations.map((i) => (
              <Link key={i.id} to="/recruitment" className="flex items-center gap-3 p-4 hover:bg-accent/50">
                <CompanyAvatar company={companies.get(i.companyId)} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{companies.get(i.companyId)?.name}</div>
                  <div className="text-xs text-muted-foreground">{formatDateTime(i.scheduledAt)} · {i.format}</div>
                </div>
                <InvitationBadge status={i.status} />
              </Link>
            ))}
          </Card>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="Verified certificates" action={<Link to="/certificates" className="text-xs text-primary hover:underline">View all</Link>} />
          <div className="grid gap-3">
            {data.certs.length === 0 && <EmptyState icon={Award} title="No certificates yet" description="Certificates are issued after a reviewer accepts your contribution." />}
            {data.certs.map((c) => (
              <Link key={c.id} to={`/certificates/${c.id}`}>
                <Card className="flex-row items-center gap-3 p-4 hover:border-primary/40">
                  <div className="grid size-9 place-items-center rounded-lg bg-teal-500/10 text-teal-600"><Award className="size-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.challengeTitle}</div>
                    <div className="text-xs text-muted-foreground">{companies.get(c.companyId)?.name} · {formatDate(c.issuedAt)} · <span className="font-mono">{c.id}</span></div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
        <section>
          <SectionTitle title="Recent notifications" action={<Link to="/notifications" className="text-xs text-primary hover:underline">View all</Link>} />
          <Card className="gap-0 divide-y p-0">
            {notifications.length === 0 && <EmptyState icon={Bell} title="No notifications" className="m-4" />}
            {notifications.slice(0, 5).map((n) => (
              <Link key={n.id} to={n.link ?? '/notifications'} className="flex gap-3 p-4 hover:bg-accent/50">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? 'bg-muted' : 'bg-primary'}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="truncate text-xs text-muted-foreground">{n.body}</div>
                </div>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
              </Link>
            ))}
          </Card>
        </section>
      </div>
    </div>
  )
}
