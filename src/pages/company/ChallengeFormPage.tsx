import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Eye, Rocket, Save, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { challengeIndicators } from '../../../shared/challenge-risk'
import { isLive } from '@/services/api'
import { useLiveSession } from '@/services/live-session'
import { fraudApi } from '@/services/admin'
import { Pill } from '@/components/shared/Pill'
import { useMyCompany } from '@/hooks/use-session'
import { quizzes } from '@/data/quizzes'
import { CATEGORY_LABEL, DIFFICULTY_LABEL } from '@/lib/format'
import type { Challenge } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { CATEGORIES, DIFFICULTIES, EMPTY_CHALLENGE, FIELDS, challengeSchema, fromChallenge, sampleChallenge, toChallengeInput, type ChallengeFormValues } from './challenge-form'

function F({ label, error, hint, children, htmlFor, className }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string; className?: string }) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export default function ChallengeFormPage() {
  const { id } = useParams()
  const company = useMyCompany()
  const existing = useAppStore((s) => s.challenges.find((c) => c.id === id))
  const allVacancies = useAppStore((s) => s.vacancies)
  const save = useAppStore((s) => s.saveChallenge)
  const allChallenges = useAppStore((s) => s.challenges)
  const navigate = useNavigate()
  const [preview, setPreview] = useState<Challenge>()
  const vacancies = useMemo(() => allVacancies.filter((v) => v.companyId === company?.id), [allVacancies, company])

  const form = useForm<ChallengeFormValues>({ resolver: zodResolver(challengeSchema), defaultValues: existing ? fromChallenge(existing) : EMPTY_CHALLENGE, mode: 'onTouched' })
  const e = form.formState.errors
  const compType = useWatch({ control: form.control, name: 'compensationType' })
  const recruiting = useWatch({ control: form.control, name: 'recruitmentOpportunity' })
  const watched = useWatch({ control: form.control }) as ChallengeFormValues
  const indicators = useMemo(() => {
    try {
      const input = toChallengeInput({ ...EMPTY_CHALLENGE, ...watched })
      return challengeIndicators({ ...input, id: existing?.id ?? 'draft', companyId: company?.id ?? '' }, allChallenges)
    } catch {
      return []
    }
  }, [watched, existing, company, allChallenges])

  if (id && (!existing || existing.companyId !== company?.id)) {
    return <EmptyState title="Challenge not found" description="You can only edit your own company’s challenges." action={<Button asChild><Link to="/company/challenges">Back</Link></Button>} />
  }

  const persist = (publish: boolean) =>
    form.handleSubmit((v) => {
      const res = save(toChallengeInput(v), publish, existing?.id)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      if (publish && isLive && useLiveSession.getState().user) {
        const input = toChallengeInput(v)
        void fraudApi
          .checkChallenge({ challenge: { ...input, id: res.id!, companyId: company!.id }, siblings: allChallenges.filter((c) => c.companyId === company!.id && c.id !== res.id).map((c) => ({ ...c })), record: true })
          .catch(() => undefined)
      }
      if (publish) {
        toast.success(existing?.status === 'published' ? 'Changes published' : 'Challenge published', {
          description: 'It is now visible in the marketplace.',
          action: { label: 'View', onClick: () => navigate(`/challenges/${res.id}`) },
        })
      } else toast.success(existing ? 'Changes saved' : 'Draft saved', { description: 'Not visible in the marketplace until published.' })
      navigate('/company/challenges')
    }, () => toast.error('Please fix the highlighted fields'))()

  const openPreview = form.handleSubmit((v) => {
    const input = toChallengeInput(v)
    setPreview({
      ...input,
      id: 'preview',
      companyId: company!.id,
      status: 'draft',
      baseApplicants: 0,
      reviewerName: '',
      reviewerTitle: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
  }, () => toast.error('Fix validation errors to preview'))

  const sel = (name: 'field' | 'category' | 'difficulty' | 'quizId' | 'vacancyId' | 'compensationType' | 'currency', options: { value: string; label: string }[], id: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Select value={String(field.value)} onValueChange={field.onChange}>
          <SelectTrigger id={id} className="w-full" aria-invalid={!!e[name]}><SelectValue placeholder="Select…" /></SelectTrigger>
          <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
      )}
    />
  )

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/company/challenges" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Manage challenges
      </Link>
      <PageHeader
        eyebrow={company?.name}
        title={existing ? 'Edit challenge' : 'Create a technical challenge'}
        description="Define a scoped, compensated problem. Engineers must pass the selected quiz before they can submit."
        actions={!existing && (
          <Button variant="outline" onClick={() => form.reset(sampleChallenge(vacancies.find((v) => v.title.includes('Frontend'))?.id ?? vacancies[0]?.id))}>
            <Wand2 /> Fill with sample
          </Button>
        )}
      />
      <form onSubmit={(ev) => { ev.preventDefault(); void persist(true) }} className="space-y-6" noValidate>
        <Card className="gap-5 p-6">
          <SectionTitle title="Problem" className="mb-0" />
          <F label="Title" htmlFor="title" error={e.title?.message}><Input id="title" aria-invalid={!!e.title} {...form.register('title')} /></F>
          <F label="Short summary" htmlFor="summary" error={e.summary?.message} hint="Shown on marketplace cards."><Input id="summary" aria-invalid={!!e.summary} {...form.register('summary')} /></F>
          <F label="Description" htmlFor="description" error={e.description?.message}><Textarea id="description" rows={5} aria-invalid={!!e.description} {...form.register('description')} /></F>
          <div className="grid gap-4 sm:grid-cols-3">
            <F label="Engineering field" htmlFor="field">{sel('field', FIELDS.map((f) => ({ value: f, label: f })), 'field')}</F>
            <F label="Challenge category" htmlFor="category">{sel('category', CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] })), 'category')}</F>
            <F label="Difficulty" htmlFor="difficulty">{sel('difficulty', DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABEL[d] })), 'difficulty')}</F>
          </div>
          <F label="Technologies" htmlFor="technologies" error={e.technologies?.message} hint="Comma-separated, e.g. React, TypeScript, PostgreSQL"><Input id="technologies" aria-invalid={!!e.technologies} {...form.register('technologies')} /></F>
        </Card>

        <Card className="gap-5 p-6">
          <SectionTitle title="Effort, compensation & deadline" className="mb-0" />
          <div className="grid gap-4 sm:grid-cols-3">
            <F label="Expected duration (hours)" htmlFor="estimatedHours" error={e.estimatedHours?.message}><Input id="estimatedHours" type="number" min={1} {...form.register('estimatedHours', { valueAsNumber: true })} /></F>
            <F label="Maximum expected effort (hours)" htmlFor="maxEffortHours" error={e.maxEffortHours?.message} hint="Shown to engineers as a hard cap."><Input id="maxEffortHours" type="number" min={1} {...form.register('maxEffortHours', { valueAsNumber: true })} /></F>
            <F label="Application deadline" htmlFor="deadline" error={e.deadline?.message}><Input id="deadline" type="date" {...form.register('deadline')} /></F>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <F label="Compensation type" htmlFor="compensationType" error={e.compensationType?.message}>{sel('compensationType', [{ value: 'paid', label: 'Paid on acceptance' }, { value: 'bounty', label: 'Sponsored bounty' }, { value: 'unpaid', label: 'Unpaid (open-source only)' }], 'compensationType')}</F>
            <F label="Amount" htmlFor="compensationAmount" error={e.compensationAmount?.message}><Input id="compensationAmount" type="number" min={0} disabled={compType === 'unpaid'} {...form.register('compensationAmount', { valueAsNumber: true })} /></F>
            <F label="Currency" htmlFor="currency">{sel('currency', [{ value: 'EUR', label: 'EUR (€)' }, { value: 'USD', label: 'USD ($)' }, { value: 'TND', label: 'TND (DT)' }], 'currency')}</F>
          </div>
        </Card>

        <Card className="gap-5 p-6">
          <SectionTitle title="Qualification & evaluation" className="mb-0" />
          <F label="Qualification quiz" htmlFor="quizId" error={e.quizId?.message}>{sel('quizId', quizzes.map((q) => ({ value: q.id, label: `${q.title} · ${q.questions.length} questions` })), 'quizId')}</F>
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Qualification requirements" htmlFor="requirements" error={e.requirements?.message} hint="One per line"><Textarea id="requirements" rows={4} {...form.register('requirements')} /></F>
            <F label="Evaluation criteria" htmlFor="evaluationCriteria" error={e.evaluationCriteria?.message} hint="One per line"><Textarea id="evaluationCriteria" rows={4} {...form.register('evaluationCriteria')} /></F>
            <F label="Submission instructions" htmlFor="submissionInstructions" error={e.submissionInstructions?.message} hint="One per line"><Textarea id="submissionInstructions" rows={4} {...form.register('submissionInstructions')} /></F>
            <F label="Milestones" htmlFor="milestones" error={e.milestones?.message} hint="One per line — engineers tick these off"><Textarea id="milestones" rows={4} {...form.register('milestones')} /></F>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="GitHub reference repository" htmlFor="referenceRepo" error={e.referenceRepo?.message}><Input id="referenceRepo" placeholder="https://github.com/org/starter" {...form.register('referenceRepo')} /></F>
            <F label="Figma reference" htmlFor="referenceFigma" error={e.referenceFigma?.message}><Input id="referenceFigma" placeholder="https://www.figma.com/file/…" {...form.register('referenceFigma')} /></F>
          </div>
        </Card>

        <Card className="gap-5 p-6">
          <SectionTitle title="Recruitment" className="mb-0" />
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Linked vacancy" htmlFor="vacancyId">{sel('vacancyId', [{ value: 'none', label: 'No linked vacancy' }, ...vacancies.map((v) => ({ value: v.id, label: v.title }))], 'vacancyId')}</F>
            <div className="space-y-1.5">
              <Label htmlFor="recruitmentOpportunity">Recruitment opportunity</Label>
              <div className="flex h-9 items-center gap-3">
                <Controller control={form.control} name="recruitmentOpportunity" render={({ field }) => <Switch id="recruitmentOpportunity" checked={field.value} onCheckedChange={field.onChange} />} />
                <span className="text-sm text-muted-foreground">{recruiting ? 'Qualified candidates enter your pipeline' : 'No hiring opportunity'}</span>
              </div>
              {e.recruitmentOpportunity && <p className="text-xs text-destructive">{e.recruitmentOpportunity.message}</p>}
            </div>
          </div>
        </Card>

        {indicators.length > 0 && (
          <div className="space-y-2 border-l-[3px] border-warning bg-warning/5 p-4">
            <div className="eyebrow text-warning">Trust & safety indicators · reviewed by moderators</div>
            <ul className="space-y-1 text-sm">
              {indicators.map((i) => (
                <li key={i.rule} className="flex gap-2">
                  <Pill tone={i.risk === 'high' ? 'red' : i.risk === 'medium' ? 'amber' : 'neutral'}>{i.risk}</Pill>
                  <span>{i.reason}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Publishing is still allowed. These rule-based checks are shown to platform moderators for human review{isLive ? ' (recorded on the server when you are signed in to a live account)' : ''}.</p>
          </div>
        )}

        <div className="sticky bottom-0 -mx-4 flex flex-col-reverse gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={openPreview}><Eye /> Preview</Button>
          <Button type="button" variant="outline" onClick={() => void persist(false)}><Save /> {existing?.status === 'published' ? 'Save (keep published)' : 'Save draft'}</Button>
          <Button type="submit"><Rocket /> {existing?.status === 'published' ? 'Update & publish' : 'Publish challenge'}</Button>
        </div>
      </form>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(undefined)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Marketplace preview</DialogTitle>
            <DialogDescription>This is how engineers will see your challenge card.</DialogDescription>
          </DialogHeader>
          {preview && <ChallengeCard challenge={preview} company={company} applicants={0} />}
          {preview && (
            <div className="space-y-2 text-sm">
              <div className="font-medium">Description</div>
              <p className="text-muted-foreground">{preview.description}</p>
              <div className="font-medium">Milestones</div>
              <ol className="list-inside list-decimal text-muted-foreground">{preview.milestones.map((m) => <li key={m}>{m}</li>)}</ol>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
