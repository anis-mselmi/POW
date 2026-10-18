import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, CheckSquare, ExternalLink, FileText, GitPullRequest, Lock, MessageSquareText, Pencil, Send, Square, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeState, useCurrentEngineer } from '@/hooks/use-session'
import { SUBMISSION_LABEL, formatDate, formatMoney } from '@/lib/format'
import type { SubmissionStatus } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { EmptyState, SectionTitle, TechTags } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'
import { StatusTimeline, StepProgress } from '@/components/shared/Timeline'
import { RubricBars } from '@/components/shared/RubricBars'
import { ReportDialog } from '@/components/shared/ReportDialog'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'
import { EvidencePanel } from '@/components/shared/EvidencePanel'
import { runEvidenceChecks } from '@/services/evidence-flow'
import { isLive } from '@/services/api'
import { useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'

const STEPS: SubmissionStatus[] = ['draft', 'submitted', 'under-review', 'accepted']

export default function WorkspacePage() {
  const { challengeId } = useParams()
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === challengeId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === challenge?.companyId))
  const allEvaluations = useAppStore((s) => s.evaluations)
  const certificates = useAppStore((s) => s.certificates)
  const toggleMilestone = useAppStore((s) => s.toggleMilestone)
  const attach = useAppStore((s) => s.attachEvidenceChecks)
  const [checking, setChecking] = useState(false)
  const engineer = useCurrentEngineer()
  const state = useChallengeState(challenge, engineer?.id)
  const sub = state?.submission
  const evaluations = useMemo(() => (sub ? allEvaluations.filter((e) => e.submissionId === sub.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : []), [allEvaluations, sub])
  const certificate = sub ? certificates.find((c) => c.submissionId === sub.id) : undefined

  if (!challenge || !state) return <EmptyState title="Workspace not found" />
  if (!state.canEnterWorkspace) {
    return (
      <EmptyState
        icon={Lock}
        title="Workspace locked"
        description={state.application ? 'Pass the qualification quiz to unlock this workspace.' : 'Apply to the challenge and pass its qualification quiz first.'}
        action={
          <Button asChild>
            <Link to={state.application ? `/quiz/${challenge.id}` : `/challenges/${challenge.id}`}>{state.application ? 'Take the quiz' : 'View challenge'}</Link>
          </Button>
        }
      />
    )
  }

  const status = sub?.status ?? 'draft'
  const done = sub?.milestonesDone ?? []
  const pct = Math.round((done.filter((m) => challenge.milestones.includes(m)).length / challenge.milestones.length) * 100)
  const editable = status === 'draft' || status === 'revision-requested'
  const stepCurrent: SubmissionStatus = status === 'revision-requested' ? 'under-review' : status === 'rejected' ? 'accepted' : status
  const stepLabels = { ...SUBMISSION_LABEL, accepted: status === 'rejected' ? 'Rejected' : 'Decision' }

  return (
    <div className="space-y-6">
      <Link to={`/challenges/${challenge.id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Challenge details
      </Link>

      <Card className="gap-5 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <CompanyAvatar company={company} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Challenge workspace</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{challenge.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {company?.name} · Due {formatDate(challenge.deadline)} · {formatMoney(challenge.compensation)} · max {challenge.maxEffortHours}h
            </p>
          </div>
          <SubmissionBadge status={status} />
        </div>
        <StepProgress steps={STEPS} current={stepCurrent} labels={stepLabels} />
        {status === 'revision-requested' && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            The reviewer requested changes. Update your submission and resubmit.
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="gap-4 p-5">
            <SectionTitle title="Overview & technical requirements" className="mb-0" />
            <p className="text-sm text-muted-foreground">{challenge.description}</p>
            <TechTags items={challenge.technologies} />
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Requirements</div>
                <ul className="space-y-1 text-sm">{challenge.requirements.map((r) => <li key={r}>• {r}</li>)}</ul>
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Evaluation criteria</div>
                <ul className="space-y-1 text-sm">{challenge.evaluationCriteria.map((r) => <li key={r}>• {r}</li>)}</ul>
              </div>
            </div>
          </Card>

          <Card className="gap-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Milestones</h2>
              <span className="text-xs text-muted-foreground">{pct}% complete</span>
            </div>
            <Progress value={pct} className="h-1.5" />
            <ul className="space-y-1">
              {challenge.milestones.map((m) => {
                const checked = done.includes(m)
                return (
                  <li key={m}>
                    <button
                      onClick={() => {
                        const res = toggleMilestone(challenge.id, m)
                        if (!res.ok) toast.error(res.error)
                      }}
                      disabled={!editable}
                      aria-pressed={checked}
                      className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {checked ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                      <span className={cn(checked && 'text-muted-foreground line-through')}>{m}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card className="gap-4 p-5">
            <SectionTitle title="Reviewer feedback" className="mb-0" />
            {evaluations.length === 0 ? (
              <EmptyState icon={MessageSquareText} title="No feedback yet" description="Feedback from the company reviewer will appear here after evaluation." className="py-6" />
            ) : (
              evaluations.map((e) => (
                <div key={e.id} className="grid gap-4 rounded-lg border p-4 md:grid-cols-[1fr_220px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{e.reviewerName}</span>
                      <SubmissionBadge status={e.decision} />
                      <span className="text-xs text-muted-foreground">{formatDate(e.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">{e.feedback}</p>
                  </div>
                  <RubricBars scores={e.scores} />
                </div>
              ))
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="gap-4 p-5">
            <h2 className="text-sm font-semibold">Your submission</h2>
            {sub && (sub.prUrl || sub.repoUrl || sub.figmaUrl) ? (
              <ul className="space-y-2 text-sm">
                {sub.prUrl && (
                  <li><a href={sub.prUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><GitPullRequest className="size-4" /> Pull request <ExternalLink className="size-3" /></a></li>
                )}
                {sub.repoUrl && (
                  <li><a href={sub.repoUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><GithubIcon className="size-4" /> Repository <ExternalLink className="size-3" /></a></li>
                )}
                {sub.figmaUrl && (
                  <li><a href={sub.figmaUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><FigmaIcon className="size-4" /> Figma file <ExternalLink className="size-3" /></a></li>
                )}
                {sub.explanation && <li className="line-clamp-4 text-muted-foreground"><FileText className="mr-1 inline size-3.5" />{sub.explanation}</li>}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No evidence links yet. Work in your own fork, then submit your pull request URL and a short technical explanation.</p>
            )}
            {editable ? (
              <Button asChild className="w-full">
                <Link to={`/workspace/${challenge.id}/submit`}>
                  {status === 'revision-requested' ? <><Pencil /> Revise & resubmit</> : sub?.explanation ? <><Send /> Continue submission</> : <><Upload /> Submit solution</>}
                </Link>
              </Button>
            ) : (
              <p className="rounded-md bg-muted p-2.5 text-xs text-muted-foreground">Submission locked while {status === 'accepted' || status === 'rejected' ? 'final' : 'under review'}.</p>
            )}
            {certificate && (
              <Button asChild variant="outline" className="w-full">
                <Link to={`/certificates/${certificate.id}`}><Award /> View certificate {certificate.id}</Link>
              </Button>
            )}
            {status === 'accepted' && !certificate && <p className="text-xs text-muted-foreground">Contribution accepted. A company reviewer must approve certificate issuance.</p>}
          </Card>

          <Card className="gap-4 p-5">
            <h2 className="text-sm font-semibold">Resources</h2>
            <div className="space-y-2">
              {challenge.referenceRepo && (
                <a href={challenge.referenceRepo} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border p-2.5 text-sm hover:bg-accent">
                  <GithubIcon className="size-4" /> <span className="flex-1 truncate">{challenge.referenceRepo.replace('https://github.com/', '')}</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                </a>
              )}
              {challenge.referenceFigma && (
                <a href={challenge.referenceFigma} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border p-2.5 text-sm hover:bg-accent">
                  <FigmaIcon className="size-4" /> <span className="flex-1 truncate">Reference Figma file</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                </a>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Submission instructions</div>
              <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">{challenge.submissionInstructions.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          </Card>

          {sub && (sub.prUrl || sub.figmaUrl) && (
            <Card className="gap-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Evidence checks</h2>
                {isLive && (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={checking}
                    onClick={async () => {
                      setChecking(true)
                      const out = await runEvidenceChecks(challenge, sub, sub.id)
                      setChecking(false)
                      if (out.status === 'skipped') toast.info(out.reason)
                      else {
                        attach(challenge.id, out.checks)
                        toast.success('Evidence re-checked')
                      }
                    }}
                  >
                    {checking ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {sub.evidenceChecks?.length ? 'Re-check' : 'Check now'}
                  </Button>
                )}
              </div>
              <EvidencePanel checks={sub.evidenceChecks} />
            </Card>
          )}

          {sub && (
            <Card className="gap-4 p-5">
              <h2 className="text-sm font-semibold">Status timeline</h2>
              <StatusTimeline events={sub.history} labels={SUBMISSION_LABEL} />
            </Card>
          )}

          <div className="flex justify-end">
            <ReportDialog type="dispute" targetId={sub?.id ?? challenge.id} targetLabel={`Submission — ${challenge.title}`} trigger={<Button variant="ghost" size="sm" className="text-muted-foreground">Open a dispute</Button>} />
          </div>
        </aside>
      </div>
    </div>
  )
}
