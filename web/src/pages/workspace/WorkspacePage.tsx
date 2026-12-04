import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, CheckSquare, ExternalLink, FileText, GitPullRequest, Loader2, Lock, MessageSquareText, Pencil, Send, ShieldCheck, Square, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { companyView, toCompensation, useChallenge } from '@/api/challenges'
import { toEvidenceCheck, toHistory, toRubricScores, useRerunChecks, useToggleMilestone, useWorkspace } from '@/api/workspace'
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

const STEPS: SubmissionStatus[] = ['draft', 'submitted', 'under-review', 'accepted']

export default function WorkspacePage() {
  const id = Number(useParams().challengeId)
  const challengeQuery = useChallenge(id)
  const challenge = challengeQuery.data
  const state = challenge?.my_state
  const workspaceQuery = useWorkspace(id, !!state?.can_enter_workspace)
  const workspace = workspaceQuery.data
  const toggle = useToggleMilestone(id)
  const rerun = useRerunChecks(id)

  if (challengeQuery.isPending || (state?.can_enter_workspace && workspaceQuery.isPending)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading workspace">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!challenge || !state) return <EmptyState title="Workspace not found" />
  if (!state.can_enter_workspace || !workspace) {
    return (
      <EmptyState
        icon={Lock}
        title="Workspace locked"
        description={state.applied ? 'Pass the qualification quiz to unlock this workspace.' : 'Apply to the challenge and pass its qualification quiz first.'}
        action={
          <Button asChild>
            <Link to={state.applied ? `/quiz/${id}` : `/challenges/${id}`}>{state.applied ? 'Take the quiz' : 'View challenge'}</Link>
          </Button>
        }
      />
    )
  }

  const company = companyView(challenge.company)
  const sub = workspace.submission
  const status = (sub?.status ?? 'draft') as SubmissionStatus
  const doneCount = workspace.milestones.filter((m) => m.done).length
  const pct = workspace.milestones.length ? Math.round((doneCount / workspace.milestones.length) * 100) : 0
  const editable = workspace.editable
  const stepCurrent: SubmissionStatus = status === 'revision-requested' ? 'under-review' : status === 'rejected' ? 'accepted' : status
  const stepLabels = { ...SUBMISSION_LABEL, accepted: status === 'rejected' ? 'Rejected' : 'Decision' }
  const checks = (sub?.evidence_checks ?? []).map(toEvidenceCheck)

  return (
    <div className="space-y-6">
      <Link to={`/challenges/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Challenge details
      </Link>

      <Card className="gap-5 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <CompanyAvatar company={company} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Challenge workspace</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{challenge.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {company.name} · Due {formatDate(challenge.deadline)} · {formatMoney(toCompensation(challenge.compensation))} · max {challenge.max_effort_hours}h
            </p>
          </div>
          <SubmissionBadge status={status} />
        </div>
        <StepProgress steps={STEPS} current={stepCurrent} labels={stepLabels} />
        {status === 'revision-requested' && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">The reviewer requested changes. Update your submission and resubmit.</div>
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
                <ul className="space-y-1 text-sm">{challenge.evaluation_criteria.map((r) => <li key={r}>• {r}</li>)}</ul>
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
              {workspace.milestones.map((m) => (
                <li key={m.id}>
                  <button
                    onClick={() => toggle.mutate(m.id, { onError: (e) => toast.error(e.message) })}
                    disabled={!editable || toggle.isPending}
                    aria-pressed={m.done}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {m.done ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                    <span className={cn(m.done && 'text-muted-foreground line-through')}>{m.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="gap-4 p-5">
            <SectionTitle title="Reviewer feedback" className="mb-0" />
            {workspace.evaluations.length === 0 ? (
              <EmptyState icon={MessageSquareText} title="No feedback yet" description="Feedback from the company reviewer will appear here after evaluation." className="py-6" />
            ) : (
              workspace.evaluations.map((e) => (
                <div key={e.id} className="grid gap-4 rounded-lg border p-4 md:grid-cols-[1fr_220px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{e.reviewer_name}</span>
                      <SubmissionBadge status={e.decision as SubmissionStatus} />
                      <span className="text-xs text-muted-foreground">{formatDate(e.created_at)}</span>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">{e.feedback}</p>
                  </div>
                  <RubricBars scores={toRubricScores(e.scores)} />
                </div>
              ))
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="gap-4 p-5">
            <h2 className="text-sm font-semibold">Your submission</h2>
            {sub && (sub.pr_url || sub.repo_url || sub.figma_url) ? (
              <ul className="space-y-2 text-sm">
                {sub.pr_url && (
                  <li>
                    <a href={sub.pr_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
                      <GitPullRequest className="size-4" /> Pull request <ExternalLink className="size-3" />
                    </a>
                  </li>
                )}
                {sub.repo_url && (
                  <li>
                    <a href={sub.repo_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
                      <GithubIcon className="size-4" /> Repository <ExternalLink className="size-3" />
                    </a>
                  </li>
                )}
                {sub.figma_url && (
                  <li>
                    <a href={sub.figma_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
                      <FigmaIcon className="size-4" /> Figma file <ExternalLink className="size-3" />
                    </a>
                  </li>
                )}
                {sub.explanation && (
                  <li className="line-clamp-4 text-muted-foreground">
                    <FileText className="mr-1 inline size-3.5" />
                    {sub.explanation}
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No evidence links yet. Work in your own fork, then submit your pull request URL and a short technical explanation.</p>
            )}
            {editable ? (
              <Button asChild className="w-full">
                <Link to={`/workspace/${id}/submit`}>
                  {status === 'revision-requested' ? (
                    <>
                      <Pencil /> Revise & resubmit
                    </>
                  ) : sub?.explanation ? (
                    <>
                      <Send /> Continue submission
                    </>
                  ) : (
                    <>
                      <Upload /> Submit solution
                    </>
                  )}
                </Link>
              </Button>
            ) : (
              <p className="rounded-md bg-muted p-2.5 text-xs text-muted-foreground">Submission locked while {status === 'accepted' || status === 'rejected' ? 'final' : 'under review'}.</p>
            )}
            {workspace.certificate_id && (
              <Button asChild variant="outline" className="w-full">
                <Link to={`/certificates/${workspace.certificate_id}`}>
                  <Award /> View certificate {workspace.certificate_id}
                </Link>
              </Button>
            )}
            {status === 'accepted' && !workspace.certificate_id && <p className="text-xs text-muted-foreground">Contribution accepted. A company reviewer must approve certificate issuance.</p>}
          </Card>

          <Card className="gap-4 p-5">
            <h2 className="text-sm font-semibold">Resources</h2>
            <div className="space-y-2">
              {challenge.reference_repo && (
                <a href={challenge.reference_repo} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border p-2.5 text-sm hover:bg-accent">
                  <GithubIcon className="size-4" /> <span className="flex-1 truncate">{challenge.reference_repo.replace('https://github.com/', '')}</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                </a>
              )}
              {challenge.reference_figma && (
                <a href={challenge.reference_figma} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border p-2.5 text-sm hover:bg-accent">
                  <FigmaIcon className="size-4" /> <span className="flex-1 truncate">Reference Figma file</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                </a>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Submission instructions</div>
              <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">{challenge.submission_instructions.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          </Card>

          {sub && (sub.pr_url || sub.figma_url) && sub.submitted_at && (
            <Card className="gap-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Evidence checks</h2>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={rerun.isPending}
                  onClick={() => rerun.mutate(undefined, { onSuccess: () => toast.success('Evidence re-checked'), onError: (e) => toast.error(e.message) })}
                >
                  {rerun.isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {checks.length ? 'Re-check' : 'Check now'}
                </Button>
              </div>
              <EvidencePanel checks={checks} />
            </Card>
          )}

          {sub && (
            <Card className="gap-4 p-5">
              <h2 className="text-sm font-semibold">Status timeline</h2>
              <StatusTimeline events={toHistory<SubmissionStatus>(sub.history)} labels={SUBMISSION_LABEL} />
            </Card>
          )}

          {sub && (
            <div className="flex justify-end">
              <ReportDialog
                type="dispute"
                targetId={String(sub.id)}
                targetLabel={`Submission — ${challenge.title}`}
                apiTarget={{ targetType: 'submission', targetId: String(sub.id) }}
                trigger={
                  <Button variant="ghost" size="sm" className="text-muted-foreground">
                    Open a dispute
                  </Button>
                }
              />
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
