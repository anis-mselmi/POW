import { api, unwrap } from '@/api/client'
import { useState, type ReactNode } from 'react'
import { Flag } from 'lucide-react'
import { toast } from 'sonner'
import type { ReportType } from '@/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const REASONS: Record<ReportType, string[]> = {
  challenge: ['Unpaid work disguised as a challenge', 'Scope larger than stated effort', 'Misleading hiring opportunity', 'Inappropriate content', 'Other'],
  user: ['Spam / off-platform recruiting', 'Harassment', 'Impersonation', 'Plagiarised submission', 'Other'],
  dispute: ['Submission ownership', 'Clarification on revision scope', 'Unfair evaluation', 'Compensation not received', 'Other'],
  'company-verification': ['Verification request'],
}

const TITLES: Record<ReportType, string> = {
  challenge: 'Report this challenge',
  user: 'Report this user',
  dispute: 'Open a dispute',
  'company-verification': 'Request verification',
}

/** A report on a server record: filed with the API's moderation queue for human review. */
export interface ApiReportTarget {
  targetType: 'user' | 'company' | 'challenge' | 'submission'
  targetId: string
}

export function ReportDialog({ type, targetLabel, trigger, apiTarget }: { type: ReportType; targetLabel: string; trigger?: ReactNode; apiTarget: ApiReportTarget }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState(REASONS[type][0])
  const [details, setDetails] = useState('')
  const [error, setError] = useState<string>()

  const submit = () => {
    if (details.trim().length < 10) {
      setError('Describe the problem in at least 10 characters.')
      return
    }
    void api
      .POST('/api/fraud/reports', { body: { target_type: apiTarget.targetType, target_id: apiTarget.targetId, reason, details: details.trim() } })
      .then(unwrap)
      .then(() => {
        toast.success('Report filed', { description: 'Sent to the moderation queue for human review.' })
        setOpen(false)
        setDetails('')
        setError(undefined)
      })
      .catch((e: Error) => setError(e.message))
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="sm" className="text-muted-foreground">
            <Flag /> Report
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{TITLES[type]}</DialogTitle>
          <DialogDescription>
            {targetLabel}. Reports go to the platform admin queue in this prototype — no real moderation team is notified.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-reason">Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="report-reason" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REASONS[type].map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-details">Details</Label>
            <Textarea id="report-details" rows={4} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Describe what happened and any relevant context…" aria-invalid={!!error} />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Submit report</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
