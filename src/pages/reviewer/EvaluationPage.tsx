import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, Check, ExternalLink, FileText, GitPullRequest, Link2, Play, RotateCcw, ShieldCheck, ThumbsUp, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useCurrentUser } from '@/hooks/use-session'
import { useMatches } from '@/services/matching'
import { canIssueCertificate } from '@/lib/workflow'
import { RUBRIC, SUBMISSION_LABEL, formatDate, rubricAverage } from '@/lib/format'
import type { ReviewDecision, RubricScores } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, PrototypeNotice, SectionTitle, TechTags } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'
import { StatusTimeline } from '@/components/shared/Timeline'
import { RubricBars, RubricRadar } from '@/components/shared/RubricBars'
import { MatchPending, MatchRing, SourceTag } from '@/components/shared/MatchScore'
import { ReportDialog } from '@/components/shared/ReportDialog'
import { EvidencePanel } from '@/components/shared/EvidencePanel'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'

const DEFAULT_SCORES: RubricScores = { correctness: 3, codeQuality: 3, problemSolving: 3, testing: 3, documentation: 3, communication: 3 }

const DECISION_COPY: Record<ReviewDecision, { title: string; body: string; cta: string }> = {
  accepted: { title: 'Accept this contribution?', body: 'The engineer is notified, the application is marked completed and you can then approve a certificate.', cta: 'Accept contribution' },
  'revision-requested': { title: 'Request a revision?', body: 'The submission unlocks so the engineer can update it and resubmit.', cta: 'Request revision' },
  rejected: { title: 'Reject this submission?', body: 'This is a final decision. The engineer will see your feedback.', cta: 'Reject submission' },
}

export default function EvaluationPage() {
  const { id } = useParams()
  const user = useCurrentUser()
  const sub = useAppStore((s) => s.submissions.find((x) => x.id === id))
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === sub?.challengeId))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === sub?.engineerId))
  const allEvals = useAppStore((s) => s.evaluations)
  const allAttempts = useAppStore((s) => s.attempts)
  const certificates = useAppStore((s) => s.certificates)
  const startReview = useAppStore((s) => s.startReview)
  const evaluate = useAppStore((s) => s.evaluateSubmission)
  const approve = useAppStore((s) => s.approveCertificate)

  const [scores, setScores] = useState<RubricScores>(DEFAULT_SCORES)
  const [feedback, setFeedback] = useState('')
  const [recommend, setRecommend] = useState(false)
  const [confirm, setConfirm] = useState<ReviewDecision>()
  const [error, setError] = useState<string>()

  const evals = useMemo(() => allEvals.filter((e) => e.submissionId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [allEvals, id])
  const attempts = useMemo(() => allAttempts.filter((a) => a.engineerId === sub?.engineerId && a.challengeId === sub?.challengeId), [allAttempts, sub])
  const oneChallenge = useMemo(() => (challenge ? [challenge] : []), [challenge])
  const noDemo = useMemo<string[]>(() => [], [])
  const { set: matchSet } = useMatches(engineer, oneChallenge, noDemo)

  if (!sub || !challenge || !engineer || !user) return <EmptyState title="Submission not found" action={<Button asChild><Link to="/reviewer">Back to queue</Link></Button>} />
  if (challenge.companyId !== user.companyId) return <EmptyState title="Not your company’s submission" description="Reviewers can only evaluate submissions for their own company." />

  const certificate = certificates.find((c) => c.submissionId === sub.id)
  const certCheck = canIssueCertificate(sub, challenge, user, certificates)
  const decidable = sub.status === 'submitted' || sub.status === 'under-review'
  const match = matchSet?.matches.get(challenge.id)
  const best = attempts.reduce((m, a) => Math.max(m, a.score), 0)

  const tryDecision = (d: ReviewDecision) => {
    if (feedback.trim().length < 10) {
      setError('Write at least a short feedback message (10+ characters).')
      return
    }
    setError(undefined)
    setConfirm(d)
  }

  const doDecision = () => {
    if (!confirm) return
    const res = evaluate(sub.id, { scores, feedback, decision: confirm, recommendInterview: recommend })
    if (res.ok) {
      toast.success(confirm === 'accepted' ? 'Contribution accepted' : confirm === 'rejected' ? 'Submission rejected' : 'Revision requested', { description: 'The engineer has been notified.' })
      setFeedback('')
    } else toast.error(res.error)
    setConfirm(undefined)
  }

  const doApprove = () => {
    const res = approve(sub.id)
    if (res.ok) toast.success(`Certificate ${res.id} issued`, { description: 'Visible on the engineer’s dashboard and verification page.' })
    else toast.error(res.error)
  }

  return (
    <div className="space-y-6">
      <Link to="/reviewer" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Review queue
      </Link>

      <Card className="gap-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <UserAvatar name={engineer.fullName} color={engineer.avatarColor} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Submission evaluation</div>
            <h1 className="text-xl font-semibold">{engineer.fullName} — {challenge.title}</h1>
            <p className="text-sm text-muted-foreground">{engineer.headline}</p>
          </div>
          <div className="flex items-center gap-2">
            <SubmissionBadge status={sub.status} />
            {sub.status === 'submitted' && (
              <Button onClick={() => { const r = startReview(sub.id); if (r.ok) toast.success('Review started — engineer notified'); else toast.error(r.error) }}>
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
                { url: sub.prUrl, label: 'Pull request', icon: GitPullRequest },
                { url: sub.repoUrl, label: 'Repository', icon: GithubIcon },
                { url: sub.figmaUrl, label: 'Figma file', icon: FigmaIcon },
              ].map((l) => (
                l.url ? (
                  <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border p-3 text-sm hover:border-primary/40 hover:bg-accent">
                    <l.icon className="size-4" /> <span className="flex-1">{l.label}</span> <ExternalLink className="size-3.5 text-muted-foreground" />
                  </a>
                ) : (
                  <div key={l.label} className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"><l.icon className="size-4" /> No {l.label.toLowerCase()}</div>
                )
              ))}
            </div>
            {sub.prUrl && <div className="truncate font-mono text-xs text-muted-foreground">{sub.prUrl}</div>}
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><FileText className="size-3.5" /> Technical explanation</div>
              <p className="whitespace-pre-line rounded-lg bg-muted/40 p-4 text-sm leading-relaxed">{sub.explanation || 'No explanation provided.'}</p>
            </div>
            {sub.supportingLinks.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Supporting links</div>
                <ul className="space-y-1">{sub.supportingLinks.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm text-primary hover:underline"><Link2 className="size-3.5" /> {l}</a></li>)}</ul>
              </div>
            )}
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Milestones completed ({sub.milestonesDone.length}/{challenge.milestones.length})</div>
              <ul className="grid gap-1 sm:grid-cols-2">
                {challenge.milestones.map((m) => (
                  <li key={m} className="flex items-center gap-2 text-sm">
                    {sub.milestonesDone.includes(m) ? <Check className="size-3.5 text-green-600" /> : <X className="size-3.5 text-muted-foreground" />}
                    <span className={cn(!sub.milestonesDone.includes(m) && 'text-muted-foreground')}>{m}</span>
                  </li>
                ))}
              </ul>
            </div>
            <PrototypeNotice>Evidence links are not fetched or authorship-verified in this prototype. Inspect them as you would in a normal code review.</PrototypeNotice>
          </Card>

          <Card className="gap-4 p-5">
            <SectionTitle title="Server evidence checks" className="mb-0" />
            <EvidencePanel checks={sub.evidenceChecks} />
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="gap-3 p-5">
              <SectionTitle title="Engineer profile" className="mb-0" action={<Link to={`/portfolio/${engineer.id}`} className="text-xs text-primary hover:underline">Portfolio</Link>} />
              <p className="text-sm text-muted-foreground">{engineer.university} · {engineer.educationLevel}</p>
              <TechTags items={engineer.skills.map((s) => s.name)} />
              <div className="flex items-center gap-3 border-t pt-3">
                {match ? <MatchRing score={match.score} /> : <MatchPending />}
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  Match score for this challenge {matchSet && <SourceTag source={matchSet.source} model={matchSet.model} reason={matchSet.fallbackReason} />}
                </p>
              </div>
            </Card>
            <Card className="gap-3 p-5">
              <SectionTitle title="Quiz results" className="mb-0" />
              <div className="flex items-center gap-3">
                <MatchRing score={best} size={52} label={`Best quiz score ${best}%`} />
                <div className="text-sm">
                  <div className="font-medium">Best score {best}%</div>
                  <div className="text-xs text-muted-foreground">{attempts.length} attempt{attempts.length === 1 ? '' : 's'} · simulated assessment</div>
                </div>
              </div>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {attempts.map((a, i) => <li key={a.id}>Attempt {i + 1}: {a.score}% {a.passed ? '✓ passed' : '✗'} · {formatDate(a.completedAt)}</li>)}
              </ul>
            </Card>
          </div>

          <Card className="gap-4 p-5">
            <SectionTitle title="Status timeline" className="mb-0" />
            <StatusTimeline events={sub.history} labels={SUBMISSION_LABEL} />
          </Card>

          {evals.length > 0 && (
            <Card className="gap-4 p-5">
              <SectionTitle title="Previous evaluations" className="mb-0" />
              {evals.map((e) => (
                <div key={e.id} className="grid gap-4 rounded-lg border p-4 md:grid-cols-[1fr_200px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{e.reviewerName}</span><SubmissionBadge status={e.decision} /><span className="text-xs text-muted-foreground">{formatDate(e.createdAt)}</span></div>
                    <p className="mt-2 text-sm text-muted-foreground">{e.feedback}</p>
                    {e.recommendInterview && <p className="mt-2 flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300"><ThumbsUp className="size-3" /> Recommended for interview</p>}
                  </div>
                  <RubricBars scores={e.scores} />
                </div>
              ))}
            </Card>
          )}
          <div className="flex justify-end"><ReportDialog type="user" targetId={engineer.id} targetLabel={`Engineer ${engineer.fullName}`} /></div>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          {(sub.status === 'accepted' || certificate) && (
            <Card className={cn('gap-3 p-5', !certificate && 'border-teal-500/40')}>
              <SectionTitle title={<span className="flex items-center gap-1.5"><Award className="size-4 text-teal" /> Certificate</span>} className="mb-0" />
              {certificate ? (
                <>
                  <p className="text-sm text-muted-foreground">Certificate <span className="font-mono text-foreground">{certificate.id}</span> was issued on {formatDate(certificate.issuedAt)} by {certificate.reviewerName}.</p>
                  <Button asChild variant="outline"><Link to={`/certificates/${certificate.id}`}>View certificate</Link></Button>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">The contribution is accepted. As an authorised reviewer for {challenge.title}, you can approve a verified contribution certificate.</p>
                  <Button onClick={doApprove} disabled={!certCheck.ok}><ShieldCheck /> Approve certificate issuance</Button>
                  {!certCheck.ok && <p className="text-xs text-muted-foreground">{certCheck.reason}</p>}
                </>
              )}
            </Card>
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
              <Button onClick={() => tryDecision('accepted')} disabled={!decidable} className="bg-green-600 text-white hover:bg-green-600/90"><Check /> Accept contribution</Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => tryDecision('revision-requested')} disabled={!decidable}><RotateCcw /> Request revision</Button>
                <Button variant="outline" onClick={() => tryDecision('rejected')} disabled={!decidable} className="text-destructive hover:text-destructive"><X /> Reject</Button>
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
                <AlertDialogDescription>{DECISION_COPY[confirm].body} Overall score: {rubricAverage(scores)}%.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={doDecision}>{DECISION_COPY[confirm].cta}</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
