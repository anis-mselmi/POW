import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, CalendarPlus, ExternalLink, GitPullRequest, Star } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap } from '@/hooks/use-session'
import { STAGE_LABEL, formatDate, formatDateTime, rubricAverage } from '@/lib/format'
import type { InterviewInvitation, RecruitmentApplication } from '@/types'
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
import { TechTags } from '@/components/shared/Blocks'

const defaultSlot = () => {
  const d = new Date(Date.now() + 5 * 86_400_000)
  d.setHours(14, 0, 0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`
}

export function InviteDialog({ record, open, onOpenChange }: { record: RecruitmentApplication; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invite = useAppStore((s) => s.inviteToInterview)
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === record.engineerId))
  const vacancy = useAppStore((s) => s.vacancies.find((v) => v.id === record.vacancyId))
  const [when, setWhen] = useState(defaultSlot)
  const [format, setFormat] = useState<InterviewInvitation['format']>('video')
  const [message, setMessage] = useState(() => `Hi ${engineer?.fullName.split(' ')[0] ?? ''}, we were impressed by your verified contribution and would love to talk${vacancy ? ` about our ${vacancy.title} role` : ''}.`)
  const [error, setError] = useState<string>()

  const submit = () => {
    if (message.trim().length < 15) return setError('Write a short personal message.')
    const res = invite(record.id, { scheduledAt: new Date(when).toISOString(), format, message: message.trim() })
    if (!res.ok) return setError(res.error)
    toast.success('Interview invitation sent', { description: `${engineer?.fullName} has been notified.` })
    setError(undefined)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite {engineer?.fullName} to interview</DialogTitle>
          <DialogDescription>The engineer can accept or decline from their dashboard.</DialogDescription>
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
                <SelectTrigger id="inv-format" className="w-full"><SelectValue /></SelectTrigger>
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit}><CalendarPlus /> Send invitation</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CandidateSheet({ record, onClose }: { record?: RecruitmentApplication; onClose: () => void }) {
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === record?.engineerId))
  const allSubs = useAppStore((s) => s.submissions)
  const allEvals = useAppStore((s) => s.evaluations)
  const allAttempts = useAppStore((s) => s.attempts)
  const allCerts = useAppStore((s) => s.certificates)
  const allInv = useAppStore((s) => s.invitations)
  const vacancy = useAppStore((s) => s.vacancies.find((v) => v.id === record?.vacancyId))
  const companies = useCompanyMap()
  const chMap = useChallengeMap()

  const data = useMemo(() => {
    if (!record) return undefined
    const accepted = allSubs.filter((s) => s.engineerId === record.engineerId && s.status === 'accepted')
    return {
      accepted: accepted.map((s) => ({ s, ev: allEvals.find((e) => e.submissionId === s.id && e.decision === 'accepted'), cert: allCerts.find((c) => c.submissionId === s.id) })),
      attempts: allAttempts.filter((a) => a.engineerId === record.engineerId && a.passed),
      invitations: allInv.filter((i) => i.recruitmentId === record.id),
    }
  }, [record, allSubs, allEvals, allAttempts, allCerts, allInv])

  return (
    <Sheet open={!!record} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {record && engineer && data && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <UserAvatar name={engineer.fullName} color={engineer.avatarColor} size="lg" />
                <div>
                  <SheetTitle>{engineer.fullName}</SheetTitle>
                  <SheetDescription>{engineer.headline}</SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-6">
              <div className="flex flex-wrap items-center gap-2">
                <StageBadge stage={record.stage} />
                {vacancy && <span className="text-sm text-muted-foreground">for {vacancy.title}</span>}
                <Button asChild variant="link" size="sm" className="ml-auto"><Link to={`/portfolio/${engineer.id}`}>Portfolio <ExternalLink /></Link></Button>
              </div>
              <TechTags items={engineer.skills.map((s) => s.name)} />
              {record.notes && <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{record.notes}</p>}

              <section>
                <h3 className="mb-2 text-sm font-semibold">Accepted contributions ({data.accepted.length})</h3>
                {data.accepted.length === 0 && <p className="text-sm text-muted-foreground">No accepted contributions yet.</p>}
                <div className="space-y-3">
                  {data.accepted.map(({ s, ev, cert }) => {
                    const ch = chMap.get(s.challengeId)
                    return (
                      <div key={s.id} className="rounded-lg border p-3">
                        <div className="text-sm font-medium">{ch?.title}</div>
                        <div className="text-xs text-muted-foreground">{companies.get(ch?.companyId ?? '')?.name} · {formatDate(s.updatedAt)}{ev && ` · ${rubricAverage(ev.scores)}%`}</div>
                        {ev && <p className="mt-2 text-sm italic text-muted-foreground">“{ev.feedback}”</p>}
                        {ev?.recommendInterview && <p className="mt-1 flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300"><Star className="size-3" /> Reviewer recommends an interview</p>}
                        <div className="mt-2 flex gap-3 text-xs">
                          {s.prUrl && <a href={s.prUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline"><GitPullRequest className="size-3" /> PR</a>}
                          {cert && <Link to={`/verify/${cert.id}`} className="flex items-center gap-1 text-primary hover:underline"><Award className="size-3" /> {cert.id}</Link>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section>
                <h3 className="mb-2 text-sm font-semibold">Passed qualifications</h3>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {data.attempts.length === 0 && <li>None</li>}
                  {data.attempts.map((a) => <li key={a.id}>• {chMap.get(a.challengeId)?.title} — {a.score}%</li>)}
                </ul>
              </section>

              {data.invitations.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold">Interview invitations</h3>
                  {data.invitations.map((i) => (
                    <div key={i.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                      <span>{formatDateTime(i.scheduledAt)} · {i.format}</span>
                      <InvitationBadge status={i.status} />
                    </div>
                  ))}
                </section>
              )}

              <section>
                <h3 className="mb-2 text-sm font-semibold">History</h3>
                <StatusTimeline events={record.history} labels={STAGE_LABEL} />
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
