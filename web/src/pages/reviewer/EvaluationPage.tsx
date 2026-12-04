import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, Check, ExternalLink, FileText, GitPullRequest, Link2, Loader2, Play, RotateCcw, ShieldCheck, Sparkles, ThumbsUp, X } from 'lucide-react'
import { toast } from 'sonner'
import { draftToSteps, useDraft, useEvaluate, useIssueCertificate, useReviewDetail, useStartReview, type DraftOut } from '@/api/reviewer'
import { toEvidenceCheck, toHistory, toRubricScores } from '@/api/workspace'
import { RUBRIC, SUBMISSION_LABEL, formatDate, rubricAverage } from '@/lib/format'
import type { ReviewDecision, RubricScores, SubmissionStatus } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, SectionTitle } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'
import { StatusTimeline } from '@/components/shared/Timeline'
import { RubricBars, RubricRadar } from '@/components/shared/RubricBars'
import { MatchRing, SourceTag } from '@/components/shared/MatchScore'
import { ReportDialog } from '@/components/shared/ReportDialog'
import { EvidencePanel } from '@/components/shared/EvidencePanel'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'

const DEFAULT_SCORES: RubricScores = { correctness: 3, codeQuality: 3, problemSolving: 3, testing: 3, documentation: 3, communication: 3 }

const DECISION_COPY: Record<ReviewDecision, { title: string; body: string; cta: string }> = {
  accepted: { title: 'Accept this contribution?', body: 'The engineer is notified, the application is marked completed and you can then approve a certificate.', cta: 'Accept contribution' },
  'revision-requested': { title: 'Request a revision?', body: 'The submission unlocks so the engineer can update it and resubmit.', cta: 'Request revision' },
  rejected: { title: 'Reject this submission?', body: 'This is a final decision. The engineer will see your feedback.', cta: 'Reject submission' },
}

/** The AI draft is a suggestion: the reviewer may copy it into the rubric and must then edit and confirm every score. */
function DraftPanel({ draft, onUse, disabled }: { draft: DraftOut | undefined; onUse: (scores: RubricScores) => void; disabled: boolean }) {
  if (!draft) return <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading draft" />
  const source = draft.ai_label === 'AI' ? 'ai' : 'rules'
  return (
    <Card className="gap-3 p-5" aria-label="AI draft">
      <SectionTitle title={<span className="flex items-center gap-1.5"><Sparkles className="size-4" /> AI draft <SourceTag source={source} /></span>} className="mb-0" />
      {draft.draft ? (
        <>
          <RubricBars scores={draftToSteps(draft.draft)} />
          {draft.confidence !== null && <p className="text-xs text-muted-foreground">Confidence {Math.round(draft.confidence * 100)}% · {draft.model_version}</p>}
          <Button variant="outline" size="sm" onClick={() => onUse(draftToSteps(draft.draft!))} disabled={disabled}>
            Use as a starting point
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No draft for this submission{draft.reason ? `: ${draft.reason}` : '.'}</p>
      )}
      <p className="text-[11px] text-muted-foreground">A suggestion only. You set every score and make the decision.</p>
    </Card>
  )
}

export default function EvaluationPage() {
  const id = Number(useParams().id)
  const detailQuery = useReviewDetail(id)
  const sub = detailQuery.data
  const decidable = sub?.status === 'submitted' || sub?.status === 'under-review'
  const draft = useDraft(id, !!sub && decidable)
  const startReview = useStartReview(id)
  const evaluate = useEvaluate(id)
  const issue = useIssueCertificate(id)

  const [scores, setScores] = useState<RubricScores>(DEFAULT_SCORES)
  const [feedback, setFeedback] = useState('')
  const [recommend, setRecommend] = useState(false)
  const [confirm, setConfirm] = useState<ReviewDecision>()
  const [draftUsed, setDraftUsed] = useState(false)
  const [ownScores, setOwnScores] = useState(false)
  const [error, setError] = useState<string>()

  if (detailQuery.isPending) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading submission">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!sub) return <EmptyState title="Submission not found" description={detailQuery.error?.message} action={<Button asChild><Link to="/reviewer">Back to queue</Link></Button>} />

  const attempts = sub.quiz_attempts
  const best = attempts.reduce((m, a) => Math.max(m, a.score ?? 0), 0)
  const checks = sub.evidence_checks.map(toEvidenceCheck)
  const evaluations = [...sub.evaluations].sort((a, b) => b.created_at.localeCompare(a.created_at))

  const tryDecision = (d: ReviewDecision) => {
    if (feedback.trim().length < 10) {
      setError('Write at least a short feedback message (10+ characters).')
      return
    }
    setError(undefined)
    setOwnScores(false)
    setConfirm(d)
  }

  const doDecision = () => {
    if (!confirm) return
    const decision = confirm
    setConfirm(undefined)
    evaluate.mutate(
      { scores, feedback, decision, recommendInterview: recommend },
      {
        onSuccess: () => {
          toast.success(decision === 'accepted' ? 'Contribution accepted' : decision === 'rejected' ? 'Submission rejected' : 'Revision requested', { description: 'The engineer has been notified.' })
          setFeedback('')
          setDraftUsed(false)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  }

  const doApprove = () =>
    issue.mutate(undefined, {
      onSuccess: (c) => toast.success(`Certificate ${c.public_id} issued`, { description: 'Visible in the engineer’s workspace and on the verification page.' }),
      onError: (e) => toast.error(e.message),
    })

  return (
    <div className="space-y-6">
      <Link to="/reviewer" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Review queue
      </Link>

      <Card className="gap-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <UserAvatar name={sub.engineer_name} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Submission evaluation</div>
            <h1 className="text-xl font-semibold">
              {sub.engineer_name} — {sub.challenge_title}
            </h1>
            <p className="text-sm text-muted-foreground">{sub.engineer_headline}</p>
          </div>
          <div className="flex items-center gap-2">
            <SubmissionBadge status={sub.status as SubmissionStatus} />
            {sub.status === 'submitted' && (
              <Button onClick={() => startReview.mutate(undefined, { onSuccess: () => toast.success('Review started — engineer notified'), onError: (e) => toast.error(e.message) })} disabled={startReview.isPending}>
                <Play /> Start review
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <Card className="gap-4 p-5">
            <SectionTitle title="Submitted evidence" className="mb-0" />
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { url: sub.pr_url, label: 'Pull request', icon: GitPullRequest },
                { url: sub.repo_url, label: 'Repository', icon: GithubIcon },
                { url: sub.figma_url, label: 'Figma file', icon: FigmaIcon },
              ].map((l) =>
                l.url ? (
                  <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border p-3 text-sm hover:border-primary/40 hover:bg-accent">
                    <l.icon className="size-4" /> <span className="flex-1">{l.label}</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                  </a>
                ) : (
                  <div key={l.label} className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                    <l.icon className="size-4" /> No {l.label.toLowerCase()}
                  </div>
                ),
              )}
            </div>
            {sub.pr_url && <div className="truncate font-mono text-xs text-muted-foreground">{sub.pr_url}</div>}
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <FileText className="size-3.5" /> Technical explanation
              </div>
              <p className="whitespace-pre-line rounded-lg bg-muted/40 p-4 text-sm leading-relaxed">{sub.explanation || 'No explanation provided.'}</p>
            </div>
            {sub.supporting_links.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Supporting links</div>
                <ul className="space-y-1">
                  {sub.supporting_links.map((l) => (
                    <li key={l}>
                      <a href={l} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm text-primary hover:underline">
                        <Link2 className="size-3.5" /> {l}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                Milestones completed ({sub.milestones.filter((m) => m.done).length}/{sub.milestones.length})
              </div>
              <ul className="grid gap-1 sm:grid-cols-2">
                {sub.milestones.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    {m.done ? <Check className="size-3.5 text-green-600" /> : <X className="size-3.5 text-muted-foreground" />}
                    <span className={cn(!m.done && 'text-muted-foreground')}>{m.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card className="gap-4 p-5">
            <SectionTitle title="Server evidence checks" className="mb-0" />
            <EvidencePanel checks={checks} />
          </Card>

          <Card className="gap-3 p-5">
            <SectionTitle title="Quiz results" className="mb-0" />
            <div className="flex items-center gap-3">
              <MatchRing score={best} size={52} label={`Best quiz score ${best}%`} />
              <div className="text-sm">
                <div className="font-medium">Best score {best}%</div>
                <div className="text-xs text-muted-foreground">
                  {attempts.length} attempt{attempts.length === 1 ? '' : 's'} · measured by the qualification quiz
                </div>
              </div>
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {attempts.map((a, i) => (
                <li key={i}>
                  Attempt {i + 1}: {a.score ?? 0}% {a.passed ? '✓ passed' : '✗'} {a.submitted_at && `· ${formatDate(a.submitted_at)}`}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="gap-4 p-5">
            <SectionTitle title="Status timeline" className="mb-0" />
            <StatusTimeline events={toHistory<SubmissionStatus>(sub.history)} labels={SUBMISSION_LABEL} />
          </Card>

          {evaluations.length > 0 && (
            <Card className="gap-4 p-5">
              <SectionTitle title="Previous evaluations" className="mb-0" />
              {evaluations.map((e) => (
                <div key={e.id} className="grid gap-4 rounded-lg border p-4 md:grid-cols-[1fr_200px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{e.reviewer_name}</span>
                      <SubmissionBadge status={e.decision as SubmissionStatus} />
                      <span className="text-xs text-muted-foreground">{formatDate(e.created_at)}</span>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">{e.feedback}</p>
                    {e.recommend_interview && (
                      <p className="mt-2 flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300">
                        <ThumbsUp className="size-3" /> Recommended for interview
                      </p>
                    )}
                  </div>
                  <RubricBars scores={toRubricScores(e.scores)} />
                </div>
              ))}
            </Card>
          )}
          <div className="flex justify-end">
            <ReportDialog type="user" targetId={String(sub.engineer_id)} targetLabel={`Engineer ${sub.engineer_name}`} apiTarget={{ targetType: 'user', targetId: String(sub.engineer_id) }} />
          </div>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          {(sub.status === 'accepted' || sub.certificate_id) && (
            <Card className={cn('gap-3 p-5', !sub.certificate_id && 'border-teal-500/40')}>
              <SectionTitle title={<span className="flex items-center gap-1.5"><Award className="size-4 text-teal" /> Certificate</span>} className="mb-0" />
              {sub.certificate_id ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Certificate <span className="font-mono text-foreground">{sub.certificate_id}</span> was issued on {formatDate(sub.certificate_issued_at!)}.
                  </p>
                  <Button asChild variant="outline">
                    <Link to={`/certificates/${sub.certificate_id}`}>View certificate</Link>
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">The contribution is accepted. As a reviewer for this company, you can approve a verified contribution certificate.</p>
                  <Button onClick={doApprove} disabled={!sub.can_issue_certificate || issue.isPending}>
                    <ShieldCheck /> Approve certificate issuance
                  </Button>
                </>
              )}
            </Card>
          )}

          {decidable && (
            <DraftPanel
              draft={draft.data}
              disabled={evaluate.isPending}
              onUse={(s) => {
                setScores(s)
                setDraftUsed(true)
                toast('Draft copied into the rubric', { description: 'Check and change every score before deciding.' })
              }}
            />
          )}

          <Card className="gap-5 p-5">
            <SectionTitle title="Evaluation rubric" className="mb-0" action={<span className="text-sm font-semibold tabular-nums">{rubricAverage(scores)}%</span>} />
            {!decidable && <p className="rounded-md bg-muted p-2.5 text-xs text-muted-foreground">{sub.status === 'revision-requested' ? 'Waiting for the engineer to resubmit.' : 'A final decision has been recorded.'}</p>}
            <RubricRadar scores={scores} height={200} />
            <div className="space-y-3">
              {RUBRIC.map((r) => (
                <div key={r.key}>
                  <div className="mb-1 flex items-baseline justify-between">
                    <Label className="text-sm">{r.label}</Label>
                    <span className="text-xs text-muted-foreground">{r.hint}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={r.label}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={scores[r.key] === n}
                        disabled={!decidable}
                        onClick={() => setScores((s) => ({ ...s, [r.key]: n }))}
                        className={cn('h-8 rounded-md border text-sm font-medium transition-colors disabled:opacity-50', scores[r.key] >= n ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="feedback">Written feedback</Label>
              <Textarea id="feedback" rows={5} value={feedback} onChange={(e) => setFeedback(e.target.value)} disabled={!decidable} placeholder="What worked, what to improve, and why…" aria-invalid={!!error} />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={recommend} onCheckedChange={(v) => setRecommend(v === true)} disabled={!decidable} /> Recommend this engineer for an interview
            </label>
            <div className="grid gap-2">
              <Button onClick={() => tryDecision('accepted')} disabled={!decidable || evaluate.isPending} className="bg-green-600 text-white hover:bg-green-600/90">
                <Check /> Accept contribution
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => tryDecision('revision-requested')} disabled={!decidable || evaluate.isPending}>
                  <RotateCcw /> Request revision
                </Button>
                <Button variant="outline" onClick={() => tryDecision('rejected')} disabled={!decidable || evaluate.isPending} className="text-destructive hover:text-destructive">
                  <X /> Reject
                </Button>
              </div>
            </div>
          </Card>
        </aside>
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(undefined)}>
        <AlertDialogContent>
          {confirm && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{DECISION_COPY[confirm].title}</AlertDialogTitle>
                <AlertDialogDescription>
                  {DECISION_COPY[confirm].body} Overall score: {rubricAverage(scores)}%.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {draftUsed && (
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox checked={ownScores} onCheckedChange={(v) => setOwnScores(v === true)} className="mt-0.5" />
                  <span>I checked every score myself. The AI draft was only a starting point and this decision is mine.</span>
                </label>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={doDecision} disabled={draftUsed && !ownScores}>
                  {DECISION_COPY[confirm].cta}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
