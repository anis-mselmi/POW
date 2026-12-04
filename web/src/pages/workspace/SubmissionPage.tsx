import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, GitPullRequest, Loader2, Lock, Save, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useChallenge, type ChallengeDetailOut } from '@/api/challenges'
import { useSaveDraft, useSubmitSolution, useWorkspace, type DraftIn, type SubmissionOut } from '@/api/workspace'
import { submissionSchema, type SubmissionFormValues } from '@/lib/validation'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { EmptyState, PageHeader } from '@/components/shared/Blocks'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'

const toDraft = (v: SubmissionFormValues): DraftIn => ({
  pr_url: v.prUrl.trim(),
  repo_url: v.repoUrl.trim(),
  figma_url: v.figmaUrl.trim(),
  explanation: v.explanation.trim(),
  supporting_links: v.supportingLinks.split('\n').map((s) => s.trim()).filter(Boolean),
})

function SubmissionForm({ challenge, submission }: { challenge: ChallengeDetailOut; submission: SubmissionOut | null }) {
  const navigate = useNavigate()
  const saveDraft = useSaveDraft(challenge.id)
  const submit = useSubmitSolution(challenge.id)
  const [pending, setPending] = useState<SubmissionFormValues>()
  const status = submission?.status ?? 'draft'
  const form = useForm<SubmissionFormValues>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      prUrl: submission?.pr_url ?? '',
      repoUrl: submission?.repo_url ?? '',
      figmaUrl: submission?.figma_url ?? '',
      explanation: submission?.explanation ?? '',
      supportingLinks: (submission?.supporting_links ?? []).join('\n'),
    },
  })
  const e = form.formState.errors
  const explanation = useWatch({ control: form.control, name: 'explanation' }) ?? ''

  const onDraft = () =>
    saveDraft.mutate(toDraft(form.getValues()), {
      onSuccess: () => toast.success('Draft saved'),
      onError: (err) => toast.error(err.message),
    })

  const onConfirm = () => {
    if (!pending) return
    const draft = toDraft(pending)
    setPending(undefined)
    submit.mutate(draft, {
      onSuccess: (out) => {
        const checked = out.evidence_checks.length > 0
        toast.success('Solution submitted for review', {
          description: checked ? 'The company reviewer has been notified. Your evidence links were checked and attached.' : 'The company reviewer has been notified.',
        })
        navigate(`/workspace/${challenge.id}`)
      },
      onError: (err) => toast.error(err.message),
    })
  }

  const isDesign = challenge.field === 'Product Design'

  return (
    <div className="mx-auto max-w-3xl">
      <Link to={`/workspace/${challenge.id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Workspace
      </Link>
      <PageHeader eyebrow="Contribution submission" title={status === 'revision-requested' ? 'Revise your submission' : 'Submit your solution'} description={challenge.title} />
      <Card className="p-6">
        <form onSubmit={form.handleSubmit((v) => setPending(v))} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="prUrl" className="flex items-center gap-1.5">
              <GitPullRequest className="size-4" /> GitHub pull request URL {!isDesign && <span className="text-xs font-normal text-muted-foreground">(recommended)</span>}
            </Label>
            <Input id="prUrl" placeholder="https://github.com/org/repo/pull/42" aria-invalid={!!e.prUrl} {...form.register('prUrl')} />
            {e.prUrl && <p className="text-xs text-destructive">{e.prUrl.message}</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="repoUrl" className="flex items-center gap-1.5">
                <GithubIcon className="size-4" /> Repository URL
              </Label>
              <Input id="repoUrl" placeholder="https://github.com/you/repo" aria-invalid={!!e.repoUrl} {...form.register('repoUrl')} />
              {e.repoUrl && <p className="text-xs text-destructive">{e.repoUrl.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="figmaUrl" className="flex items-center gap-1.5">
                <FigmaIcon className="size-4" /> Figma design URL
              </Label>
              <Input id="figmaUrl" placeholder="https://www.figma.com/file/…" aria-invalid={!!e.figmaUrl} {...form.register('figmaUrl')} />
              {e.figmaUrl && <p className="text-xs text-destructive">{e.figmaUrl.message}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="explanation">Technical explanation</Label>
            <Textarea id="explanation" rows={7} placeholder="Root cause, approach, trade-offs, how you tested it, measurable results…" aria-invalid={!!e.explanation} {...form.register('explanation')} />
            <div className="flex justify-between text-xs">
              {e.explanation ? <p className="text-destructive">{e.explanation.message}</p> : <span className="text-muted-foreground">Reviewers score communication and documentation too.</span>}
              <span className="text-muted-foreground tabular-nums">{explanation.length}/4000</span>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supportingLinks">
              Supporting links <span className="text-xs font-normal text-muted-foreground">(one per line, optional)</span>
            </Label>
            <Textarea id="supportingLinks" rows={3} placeholder="https://… benchmark results, demo video, docs" aria-invalid={!!e.supportingLinks} {...form.register('supportingLinks')} />
            {e.supportingLinks && <p className="text-xs text-destructive">{e.supportingLinks.message}</p>}
          </div>
          <p className="text-xs text-muted-foreground">
            When you submit, POW checks that public GitHub and Figma links are reachable and records the result for the reviewer. Authorship stays unverified until account connections exist. You keep ownership of your work under the challenge terms.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onDraft} disabled={saveDraft.isPending}>
              <Save /> Save draft
            </Button>
            <Button type="submit" disabled={submit.isPending}>
              {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />} {status === 'revision-requested' ? 'Resubmit for review' : 'Submit for review'}
            </Button>
          </div>
        </form>
      </Card>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit for review?</AlertDialogTitle>
            <AlertDialogDescription>Your submission will be locked while the company reviews it. You can revise it only if changes are requested.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirm}>Submit</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default function SubmissionPage() {
  const id = Number(useParams().challengeId)
  const challengeQuery = useChallenge(id)
  const challenge = challengeQuery.data
  const state = challenge?.my_state
  const workspaceQuery = useWorkspace(id, !!state?.can_enter_workspace)
  const workspace = workspaceQuery.data

  if (challengeQuery.isPending || (state?.can_enter_workspace && workspaceQuery.isPending)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading submission">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!challenge || !state) return <EmptyState title="Challenge not found" />
  if (!state.can_enter_workspace || !workspace) {
    return <EmptyState icon={Lock} title="Submission locked" description="Pass the qualification quiz first." action={<Button asChild><Link to={`/challenges/${id}`}>Back to challenge</Link></Button>} />
  }
  if (!workspace.editable) {
    return <EmptyState icon={Lock} title="Submission is locked" description="Your solution is being reviewed or has a final decision." action={<Button asChild><Link to={`/workspace/${id}`}>Back to workspace</Link></Button>} />
  }
  return <SubmissionForm challenge={challenge} submission={workspace.submission ?? null} />
}
