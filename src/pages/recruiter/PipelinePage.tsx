import { useMemo, useState } from 'react'
import { CalendarClock, CalendarPlus, ChevronRight, Eye, MoreHorizontal, Star, UserCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useEngineerMap, useMyCompany } from '@/hooks/use-session'
import { RECRUITMENT_STAGES, canMoveStage } from '@/lib/workflow'
import { STAGE_LABEL, timeAgo } from '@/lib/format'
import type { RecruitmentApplication, RecruitmentStage } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UserAvatar } from '@/components/shared/Avatars'
import { PageHeader, PrototypeNotice } from '@/components/shared/Blocks'
import { CandidateSheet, InviteDialog } from './CandidateSheet'

const COLUMN_ACCENT: Record<RecruitmentStage, string> = {
  qualified: 'bg-slate-400',
  'challenge-completed': 'bg-blue-500',
  shortlisted: 'bg-violet-500',
  interview: 'bg-teal-500',
  offer: 'bg-amber-500',
  hired: 'bg-green-500',
  rejected: 'bg-red-500',
}

export default function PipelinePage() {
  const company = useMyCompany()
  const recruitment = useAppStore((s) => s.recruitment)
  const invitations = useAppStore((s) => s.invitations)
  const shortlist = useAppStore((s) => s.shortlistCandidate)
  const move = useAppStore((s) => s.moveRecruitmentStage)
  const engineers = useEngineerMap()
  const chMap = useChallengeMap()
  const [open, setOpen] = useState<string>()
  const [inviteFor, setInviteFor] = useState<RecruitmentApplication>()
  const [dragId, setDragId] = useState<string>()
  const [over, setOver] = useState<RecruitmentStage>()

  const records = useMemo(() => recruitment.filter((r) => r.companyId === company?.id), [recruitment, company])
  const openRecord = records.find((r) => r.id === open)

  const doMove = (r: RecruitmentApplication, stage: RecruitmentStage) => {
    const res = stage === 'shortlisted' ? shortlist(r.id) : move(r.id, stage)
    if (res.ok) toast.success(`${engineers.get(r.engineerId)?.fullName} → ${STAGE_LABEL[stage]}`)
    else toast.error(res.error)
  }

  return (
    <div>
      <PageHeader
        eyebrow={company?.name}
        title="Recruitment pipeline"
        description="Drag candidates between stages or use the card menu. Engineers see every change on their recruitment page."
      />
      <PrototypeNotice className="mb-5">Hiring is always a manual recruiter decision: candidates can only be marked hired after an offer, never automatically from a quiz or challenge result.</PrototypeNotice>
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="flex min-w-max gap-3">
          {RECRUITMENT_STAGES.map((stage) => {
            const items = records.filter((r) => r.stage === stage).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            return (
              <section
                key={stage}
                aria-label={STAGE_LABEL[stage]}
                onDragOver={(e) => { e.preventDefault(); setOver(stage) }}
                onDragLeave={() => setOver((o) => (o === stage ? undefined : o))}
                onDrop={(e) => {
                  e.preventDefault()
                  setOver(undefined)
                  const r = records.find((x) => x.id === dragId)
                  if (r && r.stage !== stage) doMove(r, stage)
                  setDragId(undefined)
                }}
                className={cn('flex w-64 flex-col rounded-xl border bg-muted/40 p-2 transition-colors', over === stage && 'border-primary bg-primary/5')}
              >
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <span className={cn('size-2 rounded-full', COLUMN_ACCENT[stage])} />
                  <h2 className="text-sm font-medium">{STAGE_LABEL[stage]}</h2>
                  <span className="ml-auto rounded-full bg-background px-1.5 text-xs text-muted-foreground">{items.length}</span>
                </div>
                <div className="mt-1 flex min-h-24 flex-1 flex-col gap-2">
                  {items.map((r) => {
                    const e = engineers.get(r.engineerId)
                    const pending = invitations.find((i) => i.recruitmentId === r.id && i.status === 'pending')
                    const recommended = /recommends/i.test(r.notes)
                    return (
                      <Card
                        key={r.id}
                        draggable
                        onDragStart={() => setDragId(r.id)}
                        onDragEnd={() => setDragId(undefined)}
                        className={cn('cursor-grab gap-2 p-3 shadow-xs active:cursor-grabbing', dragId === r.id && 'opacity-50')}
                      >
                        <div className="flex items-start gap-2">
                          <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="sm" />
                          <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(r.id)}>
                            <div className="truncate text-sm font-medium hover:underline">{e?.fullName}</div>
                            <div className="truncate text-xs text-muted-foreground">{r.challengeId ? chMap.get(r.challengeId)?.title : 'Talent pool'}</div>
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${e?.fullName}`}><MoreHorizontal /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem onSelect={() => setOpen(r.id)}><Eye /> View candidate</DropdownMenuItem>
                              {(r.stage === 'qualified' || r.stage === 'challenge-completed') && <DropdownMenuItem onSelect={() => doMove(r, 'shortlisted')}><UserCheck /> Shortlist</DropdownMenuItem>}
                              {!['hired', 'rejected'].includes(r.stage) && !pending && <DropdownMenuItem onSelect={() => setInviteFor(r)}><CalendarPlus /> Invite to interview</DropdownMenuItem>}
                              <DropdownMenuSeparator />
                              <DropdownMenuSub>
                                <DropdownMenuSubTrigger><ChevronRight className="opacity-0" /> Move to…</DropdownMenuSubTrigger>
                                <DropdownMenuSubContent>
                                  <DropdownMenuLabel className="text-xs text-muted-foreground">Allowed stages</DropdownMenuLabel>
                                  {RECRUITMENT_STAGES.filter((s) => s !== r.stage).map((s) => {
                                    const check = canMoveStage(r.stage, s)
                                    return (
                                      <DropdownMenuItem key={s} disabled={!check.ok} onSelect={() => doMove(r, s)}>
                                        {STAGE_LABEL[s]}
                                      </DropdownMenuItem>
                                    )
                                  })}
                                </DropdownMenuSubContent>
                              </DropdownMenuSub>
                              {r.stage !== 'rejected' && r.stage !== 'hired' && (
                                <DropdownMenuItem className="text-destructive" onSelect={() => doMove(r, 'rejected')}><XCircle /> Reject</DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {pending && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-300"><CalendarClock className="size-3" /> Invite pending</span>}
                          {recommended && <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-1.5 py-0.5 text-[11px] text-teal-700 dark:text-teal-300"><Star className="size-3" /> Recommended</span>}
                          <span className="ml-auto text-[11px] text-muted-foreground">{timeAgo(r.updatedAt)}</span>
                        </div>
                        {(r.stage === 'qualified' || r.stage === 'challenge-completed') && (
                          <Button size="xs" variant="outline" className="w-full" onClick={() => doMove(r, 'shortlisted')}><UserCheck /> Shortlist</Button>
                        )}
                        {r.stage === 'shortlisted' && !pending && (
                          <Button size="xs" className="w-full" onClick={() => setInviteFor(r)}><CalendarPlus /> Invite to interview</Button>
                        )}
                      </Card>
                    )
                  })}
                  {items.length === 0 && <div className="grid flex-1 place-items-center rounded-lg border border-dashed py-6 text-xs text-muted-foreground">No candidates</div>}
                </div>
              </section>
            )
          })}
        </div>
      </div>
      <CandidateSheet record={openRecord} onClose={() => setOpen(undefined)} />
      {inviteFor && <InviteDialog record={inviteFor} open={!!inviteFor} onOpenChange={(o) => !o && setInviteFor(undefined)} />}
    </div>
  )
}
