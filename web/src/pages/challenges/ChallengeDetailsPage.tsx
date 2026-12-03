import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Briefcase, CalendarClock, CheckCircle2, Clock, FileQuestion, Gauge, Info, ListChecks, Scale, ShieldCheck, Upload, Users, Wallet } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount, useCurrentEngineer, useCurrentUser } from '@/hooks/use-session'
import { quizById } from '@/data/quizzes'
import { demonstratedSkills, useMatchExplanation } from '@/services/matching'
import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import { daysUntil, formatDate, formatMoney } from '@/lib/format'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, UserAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { CategoryBadge, ChallengeStatusBadge, DifficultyBadge } from '@/components/shared/Pill'
import { EmptyState, TechTags } from '@/components/shared/Blocks'
import { MatchDetails } from '@/components/shared/MatchScore'
import { GithubIcon, FigmaIcon } from '@/components/brand/BrandIcons'
import { ChallengeActions } from './ChallengeActions'

function Block({ icon: Icon, title, children }: { icon: typeof Info; title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
      </h2>
      {children}
    </Card>
  )
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag className="space-y-2 text-sm">
      {items.map((it, i) => (
        <li key={it} className="flex gap-2.5">
          {ordered ? (
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-medium">{i + 1}</span>
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden />
          )}
          <span className="text-muted-foreground">{it}</span>
        </li>
      ))}
    </Tag>
  )
}

export default function ChallengeDetailsPage() {
  const { id } = useParams()
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === id))
  const company = useAppStore((s) => s.companies.find((c) => c.id === challenge?.companyId))
  const vacancy = useAppStore((s) => s.vacancies.find((v) => v.id === challenge?.vacancyId))
  const user = useCurrentUser()
  const engineer = useCurrentEngineer()
  const applicants = useApplicantCount()
  const submissions = useAppStore((s) => s.submissions)
  const allChallenges = useAppStore((s) => s.challenges)
  const demonstrated = useMemo(() => (engineer ? demonstratedSkills(engineer.id, submissions, allChallenges) : []), [engineer, submissions, allChallenges])
  const ai = useMatchExplanation(engineer, challenge, demonstrated)

  if (!challenge || !user) {
    return <EmptyState title="Challenge not found" description="It may have been archived or removed from this demo." action={<Button asChild><Link to="/challenges">Back to marketplace</Link></Button>} />
  }

  const quiz = quizById(challenge.quizId)
  const days = daysUntil(challenge.deadline)

  return (
    <div>
      <Link to="/challenges" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Marketplace
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
        <CompanyAvatar company={company} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Link to={`/companies/${company?.id}`} className="hover:text-foreground hover:underline">
              {company?.name}
            </Link>
            {company && <VerificationBadge status={company.verification} showLabel />}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{challenge.title}</h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">{challenge.summary}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <CategoryBadge category={challenge.category} />
            <DifficultyBadge difficulty={challenge.difficulty} />
            {challenge.status !== 'published' && <ChallengeStatusBadge status={challenge.status} />}
            <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{challenge.field}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Block icon={Info} title="Problem description">
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{challenge.description}</p>
            <TechTags items={challenge.technologies} />
            <div className="flex flex-wrap gap-2">
              {challenge.referenceRepo && (
                <Button asChild variant="outline" size="sm">
                  <a href={challenge.referenceRepo} target="_blank" rel="noreferrer">
                    <GithubIcon className="size-4" /> Reference repository
                  </a>
                </Button>
              )}
              {challenge.referenceFigma && (
                <Button asChild variant="outline" size="sm">
                  <a href={challenge.referenceFigma} target="_blank" rel="noreferrer">
                    <FigmaIcon className="size-4" /> Reference Figma file
                  </a>
                </Button>
              )}
            </div>
            {(challenge.referenceRepo || challenge.referenceFigma) && <p className="text-xs text-muted-foreground">Reference links point to fictional demo resources and may not exist.</p>}
          </Block>
          <div className="grid gap-4 md:grid-cols-2">
            <Block icon={FileQuestion} title="Qualification requirements">
              <List items={challenge.requirements} />
              {quiz && (
                <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{quiz.title}</span> · {quiz.questions.length} questions · {Math.round(quiz.timeLimitSec / 60)} min · pass at {quiz.passingScore}% · {quiz.maxAttempts} attempts
                </div>
              )}
            </Block>
            <Block icon={Gauge} title="Evaluation criteria">
              <List items={challenge.evaluationCriteria} />
            </Block>
          </div>
          <Block icon={Upload} title="Submission instructions">
            <List items={challenge.submissionInstructions} ordered />
          </Block>
          <Block icon={ListChecks} title="Milestones">
            <List items={challenge.milestones} ordered />
          </Block>
          {vacancy && (
            <Block icon={Briefcase} title="Linked vacancy">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{vacancy.title}</div>
                  <div className="text-sm text-muted-foreground">
                    {vacancy.location} · {vacancy.employmentType} · {vacancy.salaryRange}
                  </div>
                </div>
                <span className="rounded-full bg-teal-500/10 px-2 py-0.5 text-xs font-medium text-teal-700 dark:text-teal-300">{vacancy.open ? 'Open' : 'Closed'}</span>
              </div>
              <p className="text-sm text-muted-foreground">{vacancy.description}</p>
              <p className="text-xs text-muted-foreground">Accepted contributions are visible to this company’s recruiters. Completing the challenge does not guarantee an interview or offer.</p>
            </Block>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Block icon={ShieldCheck} title="Reviewer">
              <div className="flex items-center gap-3">
                <UserAvatar name={challenge.reviewerName} color={company?.color} />
                <div>
                  <div className="text-sm font-medium">{challenge.reviewerName}</div>
                  <div className="text-xs text-muted-foreground">
                    {challenge.reviewerTitle} · {company?.name}
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Submissions are evaluated on a six-criteria rubric. Every decision includes written feedback.</p>
            </Block>
            <Block icon={Scale} title="Ownership & trust">
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>• {challenge.category === 'open-source' ? 'Contributions are licensed under the project’s open-source licence.' : 'You retain ownership until your contribution is accepted and paid.'}</li>
                <li>• Effort is capped at {challenge.maxEffortHours} hours.</li>
                <li>• Disputes can be raised from your workspace.</li>
              </ul>
            </Block>
          </div>
          <Block icon={Info} title={`About ${company?.name}`}>
            <p className="text-sm text-muted-foreground">{company?.description}</p>
            <div className="text-xs text-muted-foreground">
              {company?.industry} · {company?.size} · {company?.location}
            </div>
          </Block>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="gap-3 p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold">{formatMoney(challenge.compensation)}</span>
              <span className="text-xs text-muted-foreground">{challenge.compensation.type === 'paid' ? 'Paid on acceptance' : challenge.compensation.type === 'bounty' ? 'Sponsored bounty' : 'Unpaid'}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" /> Estimated</dt>
                <dd className="font-medium">~{challenge.estimatedHours} hours</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Wallet className="size-3" /> Effort cap</dt>
                <dd className="font-medium">{challenge.maxEffortHours} hours max</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="size-3" /> Deadline</dt>
                <dd className="font-medium">{formatDate(challenge.deadline)}</dd>
                <dd className="text-xs text-muted-foreground">{days > 0 ? `${days} days left` : 'Closed'}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Users className="size-3" /> Applicants</dt>
                <dd className="font-medium">{applicants(challenge)}</dd>
              </div>
            </dl>
            <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
              <Briefcase className="size-3.5 text-teal" aria-hidden />
              {challenge.recruitmentOpportunity ? <span><span className="font-medium">Hiring opportunity</span> — may lead to an interview</span> : <span className="text-muted-foreground">No hiring opportunity attached</span>}
            </div>
          </Card>
          <ChallengeActions challenge={challenge} user={user} />
          {engineer && (
            <Card className="p-5">
              {ai.loading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Computing AI match and explanation…
                </div>
              ) : ai.data ? (
                <MatchDetails match={ai.data.match} summary={ai.data.text} summarySource={ai.data.textSource} />
              ) : ai.fallback ? (
                <MatchDetails match={ai.fallback} fallbackReason={ai.error} />
              ) : null}
            </Card>
          )}
        </aside>
      </div>
    </div>
  )
}
