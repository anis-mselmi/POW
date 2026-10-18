import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, GitPullRequest, Lock, Save, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type SubmissionInput } from '@/store/app-store'
import { useChallengeState, useCurrentEngineer } from '@/hooks/use-session'
import { submissionSchema, type SubmissionFormValues } from '@/lib/validation'
import { runEvidenceChecks } from '@/services/evidence-flow'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { EmptyState, PageHeader, PrototypeNotice } from '@/components/shared/Blocks'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'

const toInput = (v: SubmissionFormValues): SubmissionInput => ({
  prUrl: v.prUrl.trim(),
  repoUrl: v.repoUrl.trim(),
  figmaUrl: v.figmaUrl.trim(),
  explanation: v.explanation.trim(),
  supportingLinks: v.supportingLinks.split('\n').map((s) => s.trim()).filter(Boolean),
})

export default function SubmissionPage() {
  const { challengeId } = useParams()
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === challengeId))
  const saveDraft = useAppStore((s) => s.saveSubmissionDraft)
  const submit = useAppStore((s) => s.submitSolution)
  const attach = useAppStore((s) => s.attachEvidenceChecks)
  const engineer = useCurrentEngineer()
  const state = useChallengeState(challenge, engineer?.id)
  const navigate = useNavigate()
  const [pending, setPending] = useState<SubmissionFormValues>()
  const sub = state?.submission

  const form = useForm<SubmissionFormValues>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      prUrl: sub?.prUrl ?? '',
      repoUrl: sub?.repoUrl ?? '',
      figmaUrl: sub?.figmaUrl ?? '',
      explanation: sub?.explanation ?? '',
      supportingLinks: (sub?.supportingLinks ?? []).join('\n'),
    },
  })
  const e = form.formState.errors
  const explanation = useWatch({ control: form.control, name: 'explanation' }) ?? ''

  if (!challenge || !state) return <EmptyState title="Challenge not found" />
  if (!state.canEnterWorkspace) {
    return <EmptyState icon={Lock} title="Submission locked" description="Pass the qualification quiz first." action={<Button asChild><Link to={`/challenges/${challenge.id}`}>Back to challenge</Link></Button>} />
  }
  const status = sub?.status ?? 'draft'
  if (status !== 'draft' && status !== 'revision-requested') {
    return <EmptyState icon={Lock} title="Submission is locked" description="Your solution is being reviewed or has a final decision." action={<Button asChild><Link to={`/workspace/${challenge.id}`}>Back to workspace</Link></Button>} />
  }

  const onDraft = () => {
    const v = form.getValues()
    const res = saveDraft(challenge.id, toInput(v))
    if (res.ok) toast.success('Draft saved locally')
    else toast.error(res.error)
  }

  const onConfirm = () => {
    if (!pending) return
    const input = toInput(pending)
    const res = submit(challenge.id, input)
    setPending(undefined)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success('Solution submitted for review', { description: 'The company reviewer has been notified.' })
    navigate(`/workspace/${challenge.id}`)
    void runEvidenceChecks(challenge, input, res.id!).then((out) => {
      if (out.status === 'skipped') {
        toast.info('Evidence not checked', { description: out.reason })
        return
      }
      attach(challenge.id, out.checks)
      toast.success('Evidence checked by the SkillBridge API', { description: 'Results are attached to your submission for the reviewer.' })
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
            <Label htmlFor="prUrl" className="flex items-center gap-1.5"><GitPullRequest className="size-4" /> GitHub pull request URL {!isDesign && <span className="text-xs font-normal text-muted-foreground">(recommended)</span>}</Label>
            <Input id="prUrl" placeholder="https://github.com/org/repo/pull/42" aria-invalid={!!e.prUrl} {...form.register('prUrl')} />
            {e.prUrl && <p className="text-xs text-destructive">{e.prUrl.message}</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="repoUrl" className="flex items-center gap-1.5"><GithubIcon className="size-4" /> Repository URL</Label>
              <Input id="repoUrl" placeholder="https://github.com/you/repo" aria-invalid={!!e.repoUrl} {...form.register('repoUrl')} />
              {e.repoUrl && <p className="text-xs text-destructive">{e.repoUrl.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="figmaUrl" className="flex items-center gap-1.5"><FigmaIcon className="size-4" /> Figma design URL</Label>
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
            <Label htmlFor="supportingLinks">Supporting links <span className="text-xs font-normal text-muted-foreground">(one per line, optional)</span></Label>
            <Textarea id="supportingLinks" rows={3} placeholder="https://… benchmark results, demo video, docs" aria-invalid={!!e.supportingLinks} {...form.register('supportingLinks')} />
            {e.supportingLinks && <p className="text-xs text-destructive">{e.supportingLinks.message}</p>}
          </div>
          <PrototypeNotice>
            Links are format-validated only. SkillBridge does not fetch or verify that you authored the linked pull request in this prototype. You keep ownership of your work under the challenge terms.
          </PrototypeNotice>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onDraft}>
              <Save /> Save draft
            </Button>
            <Button type="submit">
              <Send /> {status === 'revision-requested' ? 'Resubmit for review' : 'Submit for review'}
            </Button>
          </div>
        </form>
      </Card>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit for review?</AlertDialogTitle>
            <AlertDialogDescription>Your submission will be locked while {challenge.reviewerName} reviews it. You can revise it only if changes are requested.</AlertDialogDescription>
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
