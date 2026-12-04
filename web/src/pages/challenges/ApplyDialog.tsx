import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Send } from 'lucide-react'
import { toast } from 'sonner'
import { toCompensation, useApply, type ChallengeDetailOut } from '@/api/challenges'
import { formatMoney } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const schema = z.object({
  motivation: z.string().trim().min(20, 'Tell the company briefly why you are a good fit (20+ characters)').max(600),
  terms: z.boolean().refine((v) => v, 'Please confirm the challenge terms'),
})
type Values = z.infer<typeof schema>

export function ApplyDialog({ challenge }: { challenge: ChallengeDetailOut }) {
  const apply = useApply(challenge.id)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const { register, handleSubmit, formState, reset } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { motivation: '', terms: false } })

  const onSubmit = (v: Values) => {
    apply.mutate(v.motivation, {
      onSuccess: () => {
        toast.success('Application submitted', {
          description: 'Next step: pass the qualification quiz.',
          action: { label: 'Start quiz', onClick: () => navigate(`/quiz/${challenge.id}`) },
        })
        setOpen(false)
        reset()
      },
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full" size="lg">
          <Send /> Apply to challenge
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Apply to “{challenge.title}”</DialogTitle>
          <DialogDescription>After applying you will take a short qualification quiz to unlock the workspace.</DialogDescription>
        </DialogHeader>
        <form id="apply-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="motivation">Why are you a good fit?</Label>
            <Textarea id="motivation" rows={4} aria-invalid={!!formState.errors.motivation} {...register('motivation')} placeholder="Relevant experience, what you would focus on first…" />
            {formState.errors.motivation && <p className="text-xs text-destructive">{formState.errors.motivation.message}</p>}
          </div>
          <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
            <div className="font-medium text-foreground">Challenge terms</div>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              <li>Compensation: {formatMoney(toCompensation(challenge.compensation))} on acceptance</li>
              <li>Maximum expected effort: {challenge.max_effort_hours} hours — report the challenge if it exceeds this</li>
              <li>
                Ownership: {challenge.category === 'open-source' ? 'contributions are licensed under the project’s open-source licence' : 'you keep ownership until your contribution is accepted and paid'}
              </li>
            </ul>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...register('terms')} />
            <span className="text-muted-foreground">I have read the scope, effort cap and ownership terms.</span>
          </label>
          {formState.errors.terms && <p className="text-xs text-destructive">{formState.errors.terms.message}</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="apply-form" disabled={apply.isPending}>
            Submit application
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
