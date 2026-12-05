import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Briefcase, CalendarClock, CheckCircle2, Clock, FileQuestion, Gauge, Info, ListChecks, Loader2, Scale, Upload, Users, Wallet } from 'lucide-react'
import { useMe } from '@/api/session'
import { cardView, companyView, toCompensation, useCachedMatch, useChallenge } from '@/api/challenges'
import { daysUntil, formatDate, formatMoney } from '@/lib/format'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, LiveVerificationBadge, VerificationBadge } from '@/components/shared/Avatars'
import { CategoryBadge, ChallengeStatusBadge, DifficultyBadge } from '@/components/shared/Pill'
import { EmptyState, TechTags } from '@/components/shared/Blocks'
import { ApiMatchPanel } from '@/components/shared/MatchScore'
import { GithubIcon, FigmaIcon } from '@/components/brand/BrandIcons'
import type { ChallengeStatus } from '@/types'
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
  const id = Number(useParams().id)
  const me = useMe().data ?? null
  const query = useChallenge(id)
  const match = useCachedMatch(id)
  const challenge = query.data

  if (query.isPending && Number.isInteger(id)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading challenge">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!challenge || !me) {
    return <EmptyState title="Challenge not found" description="It may have been archived or removed." action={<Button asChild><Link to="/challenges">Back to marketplace</Link></Button>} />
  }

  const view = cardView(challenge)
  const company = companyView(challenge.company)
  const compensation = toCompensation(challenge.compensation)
  const days = daysUntil(challenge.deadline)
  const isEngineer = me.roles.includes('engineer')

  return (
    <div>
      <Link to="/challenges" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Marketplace
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
        <CompanyAvatar company={company} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Link to={`/companies/${challenge.company.id}`} className="hover:text-foreground hover:underline">
              {company.name}
            </Link>
            {company.synthetic === false ? company.verification === 'verified' && <LiveVerificationBadge status="VERIFIED" /> : <VerificationBadge status={company.verification} showLabel />}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{challenge.title}</h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">{challenge.summary}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <CategoryBadge category={view.category} />
            <DifficultyBadge difficulty={view.difficulty} />
            {challenge.status !== 'published' && <ChallengeStatusBadge status={challenge.status as ChallengeStatus} />}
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
              {challenge.reference_repo && (
                <Button asChild variant="outline" size="sm">
                  <a href={challenge.reference_repo} target="_blank" rel="noreferrer">
                    <GithubIcon className="size-4" /> Reference repository
                  </a>
                </Button>
              )}
              {challenge.reference_figma && (
                <Button asChild variant="outline" size="sm">
                  <a href={challenge.reference_figma} target="_blank" rel="noreferrer">
                    <FigmaIcon className="size-4" /> Reference Figma file
                  </a>
                </Button>
              )}
            </div>
          </Block>
          <div className="grid gap-4 md:grid-cols-2">
            <Block icon={FileQuestion} title="Qualification requirements">
              <List items={challenge.requirements} />
              <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{challenge.quiz.topic} quiz</span> · {challenge.quiz.question_count} questions · {Math.round(challenge.quiz.time_limit_seconds / 60)} min · pass at {challenge.quiz.passing_score}% · {challenge.quiz.max_attempts} attempts
              </div>
            </Block>
            <Block icon={Gauge} title="Evaluation criteria">
              <List items={challenge.evaluation_criteria} />
            </Block>
          </div>
          <Block icon={Upload} title="Submission instructions">
            <List items={challenge.submission_instructions} ordered />
          </Block>
          <Block icon={ListChecks} title="Milestones">
            <List items={challenge.milestones.map((m) => m.title)} ordered />
          </Block>
          <Block icon={Scale} title="Ownership & trust">
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li>• {challenge.category === 'open-source' ? 'Contributions are licensed under the project’s open-source licence.' : 'You retain ownership until your contribution is accepted and paid.'}</li>
              <li>• Effort is capped at {challenge.max_effort_hours} hours.</li>
              <li>• Submissions are evaluated by the company’s reviewers on a six-criteria rubric, with written feedback.</li>
              <li>• Disputes can be raised from your workspace.</li>
            </ul>
          </Block>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="gap-3 p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold">{formatMoney(compensation)}</span>
              <span className="text-xs text-muted-foreground">{compensation.type === 'paid' ? 'Paid on acceptance' : compensation.type === 'bounty' ? 'Sponsored bounty' : 'Unpaid'}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" /> Estimated</dt>
                <dd className="font-medium">~{challenge.estimated_hours} hours</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Wallet className="size-3" /> Effort cap</dt>
                <dd className="font-medium">{challenge.max_effort_hours} hours max</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="size-3" /> Deadline</dt>
                <dd className="font-medium">{formatDate(challenge.deadline)}</dd>
                <dd className="text-xs text-muted-foreground">{days > 0 ? `${days} days left` : 'Closed'}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground"><Users className="size-3" /> Applicants</dt>
                <dd className="font-medium">{challenge.applicants}</dd>
              </div>
            </dl>
            <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
              <Briefcase className="size-3.5 text-teal" aria-hidden />
              {challenge.recruitment_opportunity ? (
                <span>
                  <span className="font-medium">Hiring opportunity</span> — may lead to an interview
                </span>
              ) : (
                <span className="text-muted-foreground">No hiring opportunity attached</span>
              )}
            </div>
          </Card>
          <ChallengeActions challenge={challenge} user={me} />
          {isEngineer && (
            <Card className="p-5">
              {match ? (
                <ApiMatchPanel score={match.score} source={match.ai_label === 'AI' ? 'ai' : 'rules'} demo={match.synthetic_demo} reasons={match.reasons} missing={match.missing_skills} eligible={match.eligible} note={match.note} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your match score for this challenge is shown in the{' '}
                  <Link to="/challenges" className="font-medium text-foreground underline underline-offset-2">
                    marketplace
                  </Link>
                  .
                </p>
              )}
            </Card>
          )}
        </aside>
      </div>
    </div>
  )
}
