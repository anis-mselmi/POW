import { useMemo, useState } from 'react'
import { CalendarClock, CalendarPlus, ChevronRight, Eye, FileSignature, MoreHorizontal, Star, UserCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useMoveStage, usePipeline, type PipelineEntry } from '@/api/recruitment'
import { RECRUITMENT_STAGES, canMoveStage } from '@/lib/workflow'
import { STAGE_LABEL, timeAgo } from '@/lib/format'
import type { RecruitmentStage } from '@/types'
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
import { PageHeader } from '@/components/shared/Blocks'
import { CandidateSheet, InviteDialog, OfferDialog } from './CandidateSheet'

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
  const pipeline = usePipeline()
  const move = useMoveStage()
  const [open, setOpen] = useState<number>()
  const [inviteFor, setInviteFor] = useState<PipelineEntry>()
  const [offerFor, setOfferFor] = useState<PipelineEntry>()
  const [dragId, setDragId] = useState<number>()
  const [over, setOver] = useState<RecruitmentStage>()
  const records = useMemo(() => pipeline.data ?? [], [pipeline.data])
  const companyName = records[0]?.company_name

  const doMove = (r: PipelineEntry, stage: RecruitmentStage) =>
    move.mutate({ id: r.id, stage }, { onSuccess: () => toast.success(`${r.engineer_name} → ${STAGE_LABEL[stage]}`), onError: (e) => toast.error(e.message) })

  return (
    <div>
      <PageHeader
        eyebrow={companyName}
        title="Recruitment pipeline"
        description="Drag candidates between stages or use the card menu. Engineers see every change on their recruitment page."
      />
      <p className="mb-5 border-l-[3px] border-foreground/30 pl-3 text-sm text-muted-foreground">Hiring is always a manual recruiter decision: a candidate can be marked hired only after an offer is recorded, never automatically from a quiz or challenge result.</p>
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="flex min-w-max gap-3">
          {RECRUITMENT_STAGES.map((stage) => {
            const items = records.filter((r) => r.stage === stage).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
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
                    const pending = r.invitations.find((i) => i.status === 'pending')
                    const recommended = r.recommended
                    const current = r.stage as RecruitmentStage
                    return (
                      <Card
                        key={r.id}
                        draggable
                        onDragStart={() => setDragId(r.id)}
                        onDragEnd={() => setDragId(undefined)}
                        className={cn('cursor-grab gap-2 p-3 shadow-xs active:cursor-grabbing', dragId === r.id && 'opacity-50')}
                      >
                        <div className="flex items-start gap-2">
                          <UserAvatar name={r.engineer_name} size="sm" />
                          <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(r.id)}>
                            <div className="truncate text-sm font-medium hover:underline">{r.engineer_name}</div>
                            <div className="truncate text-xs text-muted-foreground">{r.challenge_title ?? 'Talent pool'}</div>
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${r.engineer_name}`}><MoreHorizontal /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem onSelect={() => setOpen(r.id)}><Eye /> View candidate</DropdownMenuItem>
                              {(r.stage === 'qualified' || r.stage === 'challenge-completed') && <DropdownMenuItem onSelect={() => doMove(r, 'shortlisted')}><UserCheck /> Shortlist</DropdownMenuItem>}
                              {!['hired', 'rejected'].includes(r.stage) && !pending && <DropdownMenuItem onSelect={() => setInviteFor(r)}><CalendarPlus /> Invite to interview</DropdownMenuItem>}
                              {r.stage === 'offer' && r.offers === 0 && <DropdownMenuItem onSelect={() => setOfferFor(r)}><FileSignature /> Record offer</DropdownMenuItem>}
                              <DropdownMenuSeparator />
                              <DropdownMenuSub>
                                <DropdownMenuSubTrigger><ChevronRight className="opacity-0" /> Move to…</DropdownMenuSubTrigger>
                                <DropdownMenuSubContent>
                                  <DropdownMenuLabel className="text-xs text-muted-foreground">Allowed stages</DropdownMenuLabel>
                                  {RECRUITMENT_STAGES.filter((s) => s !== r.stage).map((s) => {
                                    const check = canMoveStage(current, s)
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
                          <span className="ml-auto text-[11px] text-muted-foreground">{timeAgo(r.updated_at)}</span>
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
      <CandidateSheet entryId={open} onClose={() => setOpen(undefined)} />
      {inviteFor && <InviteDialog entry={inviteFor} open={!!inviteFor} onOpenChange={(o) => !o && setInviteFor(undefined)} />}
      {offerFor && <OfferDialog entry={offerFor} open={!!offerFor} onOpenChange={(o) => !o && setOfferFor(undefined)} />}
    </div>
  )
}
