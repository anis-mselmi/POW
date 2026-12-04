import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, CalendarPlus, FileSignature, GitPullRequest, Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { toStageHistory, useEntryDetail, useInvite, useRecordOffer, type PipelineEntry } from '@/api/recruitment'
import { STAGE_LABEL, formatDate, formatDateTime } from '@/lib/format'
import type { InterviewInvitation, InvitationStatus, RecruitmentStage } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { UserAvatar } from '@/components/shared/Avatars'
import { InvitationBadge, StageBadge } from '@/components/shared/Pill'
import { StatusTimeline } from '@/components/shared/Timeline'

const defaultSlot = () => {
  const d = new Date(Date.now() + 5 * 86_400_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`
}

export function InviteDialog({ entry, open, onOpenChange }: { entry: PipelineEntry; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invite = useInvite()
  const [when, setWhen] = useState(defaultSlot)
  const [format, setFormat] = useState<InterviewInvitation['format']>('video')
  const [message, setMessage] = useState(() => `Hi ${entry.engineer_name.split(' ')[0]}, we were impressed by your verified contribution and would love to talk.`)
  const [error, setError] = useState<string>()

  const submit = () => {
    if (message.trim().length < 15) return setError('Write a short personal message.')
    invite.mutate(
      { id: entry.id, scheduledAt: new Date(when).toISOString(), format, message: message.trim() },
      {
        onSuccess: () => {
          toast.success('Interview invitation sent', { description: `${entry.engineer_name} has been notified.` })
          setError(undefined)
          onOpenChange(false)
        },
        onError: (e) => setError(e.message),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite {entry.engineer_name} to interview</DialogTitle>
          <DialogDescription>The engineer can accept or decline from their recruitment page.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="inv-when">Date & time</Label>
              <Input id="inv-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-format">Format</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as InterviewInvitation['format'])}>
                <SelectTrigger id="inv-format" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="video">Video call</SelectItem>
                  <SelectItem value="onsite">On-site</SelectItem>
                  <SelectItem value="phone">Phone</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inv-msg">Message</Label>
            <Textarea id="inv-msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={invite.isPending}>
            <CalendarPlus /> Send invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function OfferDialog({ entry, open, onOpenChange }: { entry: PipelineEntry; open: boolean; onOpenChange: (o: boolean) => void }) {
  const record = useRecordOffer()
  const [note, setNote] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record an offer for {entry.engineer_name}</DialogTitle>
          <DialogDescription>An offer must be on record before the candidate can be marked hired. The hiring decision stays yours.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="offer-note">Offer note</Label>
          <Textarea id="offer-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Role, start date, terms…" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={record.isPending}
            onClick={() =>
              record.mutate(
                { id: entry.id, note: note.trim() },
                { onSuccess: () => { toast.success('Offer recorded'); onOpenChange(false) }, onError: (e) => toast.error(e.message) },
              )
            }
          >
            <FileSignature /> Record offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CandidateSheet({ entryId, onClose }: { entryId?: number; onClose: () => void }) {
  const detail = useEntryDetail(entryId)
  const entry = detail.data

  return (
    <Sheet open={entryId !== undefined} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {!entry ? (
          <Loader2 className="m-6 size-5 animate-spin text-muted-foreground" aria-label="Loading candidate" />
        ) : (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <UserAvatar name={entry.engineer_name} size="lg" />
                <div>
                  <SheetTitle>{entry.engineer_name}</SheetTitle>
                  <SheetDescription>{entry.engineer_headline}</SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-6">
              <div className="flex flex-wrap items-center gap-2">
                <StageBadge stage={entry.stage as RecruitmentStage} />
                {entry.challenge_title && <span className="text-sm text-muted-foreground">via {entry.challenge_title}</span>}
              </div>
              {entry.notes && <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{entry.notes}</p>}

              <section>
                <h3 className="mb-2 text-sm font-semibold">Accepted contributions ({entry.contributions.length})</h3>
                {entry.contributions.length === 0 && <p className="text-sm text-muted-foreground">No accepted contributions yet.</p>}
                <div className="space-y-3">
                  {entry.contributions.map((c) => (
                    <div key={`${c.challenge_title}-${c.accepted_at}`} className="rounded-lg border p-3">
                      <div className="text-sm font-medium">{c.challenge_title}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.company_name} · {formatDate(c.accepted_at)}
                        {c.percent !== null && ` · ${c.percent}%`}
                      </div>
                      {c.feedback && <p className="mt-2 text-sm italic text-muted-foreground">“{c.feedback}”</p>}
                      {c.recommend_interview && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300">
                          <Star className="size-3" /> Reviewer recommends an interview
                        </p>
                      )}
                      <div className="mt-2 flex gap-3 text-xs">
                        {c.pr_url && (
                          <a href={c.pr_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                            <GitPullRequest className="size-3" /> PR
                          </a>
                        )}
                        {c.certificate_id && (
                          <Link to={`/certificates/${c.certificate_id}`} className="flex items-center gap-1 text-primary hover:underline">
                            <Award className="size-3" /> {c.certificate_id}
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">Written feedback is shown only for your own company’s challenges.</p>
              </section>

              <section>
                <h3 className="mb-2 text-sm font-semibold">Passed qualifications (measured by quiz)</h3>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {entry.passed_quizzes.length === 0 && <li>None</li>}
                  {entry.passed_quizzes.map((q, i) => (
                    <li key={i}>
                      • {q.challenge_title} — {q.score ?? 0}%
                    </li>
                  ))}
                </ul>
              </section>

              {entry.invitations.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold">Interview invitations</h3>
                  {entry.invitations.map((i) => (
                    <div key={i.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                      <span>
                        {formatDateTime(i.scheduled_at)} · {i.format}
                      </span>
                      <InvitationBadge status={i.status as InvitationStatus} />
                    </div>
                  ))}
                </section>
              )}

              <section>
                <h3 className="mb-2 text-sm font-semibold">History</h3>
                <StatusTimeline events={toStageHistory(entry.history)} labels={STAGE_LABEL} />
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
