import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, CheckCircle2, ClipboardList, Hourglass, Loader2, RotateCcw } from 'lucide-react'
import { useMe } from '@/api/session'
import { useReviewQueue, type ReviewQueueItem } from '@/api/reviewer'
import { timeAgo } from '@/lib/format'
import type { SubmissionStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'

type Tab = 'queue' | 'revision' | 'certificates' | 'decided'

export default function ReviewerDashboard() {
  const me = useMe().data
  const queue = useReviewQueue()
  const [tab, setTab] = useState<Tab>('queue')
  const subs = queue.data ?? []

  const groups: Record<Tab, ReviewQueueItem[]> = {
    queue: subs.filter((s) => s.status === 'submitted' || s.status === 'under-review'),
    revision: subs.filter((s) => s.status === 'revision-requested'),
    certificates: subs.filter((s) => s.status === 'accepted' && !s.has_certificate),
    decided: subs.filter((s) => s.status === 'accepted' || s.status === 'rejected'),
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={me?.name ?? 'Reviewer'} title="Review queue" description="Evaluate submissions for your company’s challenges. Decisions update the engineer’s workspace." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard index={0} label="Pending review" value={groups.queue.filter((s) => s.status === 'submitted').length} icon={ClipboardList} tone="blue" />
        <KpiCard index={1} label="In review" value={groups.queue.filter((s) => s.status === 'under-review').length} icon={Hourglass} tone="violet" />
        <KpiCard index={2} label="Awaiting revision" value={groups.revision.length} icon={RotateCcw} tone="amber" />
        <KpiCard index={3} label="Certificates to approve" value={groups.certificates.length} icon={Award} tone="teal" />
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="queue">To review ({groups.queue.length})</TabsTrigger>
          <TabsTrigger value="revision">Revisions ({groups.revision.length})</TabsTrigger>
          <TabsTrigger value="certificates">Certificates ({groups.certificates.length})</TabsTrigger>
          <TabsTrigger value="decided">Decided ({groups.decided.length})</TabsTrigger>
        </TabsList>
      </Tabs>
      {queue.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading queue" />
      ) : queue.isError ? (
        <EmptyState title="The queue could not be loaded" description={queue.error.message} />
      ) : groups[tab].length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Nothing here" description="New submissions for your challenges will appear in this queue." />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Engineer</TableHead>
                <TableHead>Challenge</TableHead>
                <TableHead className="hidden text-right md:table-cell">Quiz</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Updated</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups[tab].map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar name={s.engineer_name} size="sm" />
                      <div className="truncate font-medium">{s.engineer_name}</div>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-56 truncate">{s.challenge_title}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{s.best_quiz_score === null ? '—' : `${s.best_quiz_score}%`}</TableCell>
                  <TableCell>
                    <SubmissionBadge status={s.status as SubmissionStatus} />
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{timeAgo(s.updated_at)}</TableCell>
                  <TableCell className="pr-5 text-right">
                    <Button asChild size="sm" variant={tab === 'queue' || tab === 'certificates' ? 'default' : 'outline'}>
                      <Link to={`/reviewer/submissions/${s.id}`}>{tab === 'queue' ? 'Review' : tab === 'certificates' ? 'Approve' : 'Open'}</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
