import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, CheckCircle2, ClipboardList, Hourglass, RotateCcw } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCurrentUser, useEngineerMap, useMyCompany } from '@/hooks/use-session'
import { timeAgo } from '@/lib/format'
import type { ChallengeSubmission } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader } from '@/components/shared/Blocks'
import { SubmissionBadge } from '@/components/shared/Pill'

type Tab = 'queue' | 'revision' | 'certificates' | 'decided'

export default function ReviewerDashboard() {
  const user = useCurrentUser()
  const company = useMyCompany()
  const challenges = useAppStore((s) => s.challenges)
  const submissions = useAppStore((s) => s.submissions)
  const attempts = useAppStore((s) => s.attempts)
  const certificates = useAppStore((s) => s.certificates)
  const engineers = useEngineerMap()
  const chMap = useChallengeMap()
  const [tab, setTab] = useState<Tab>('queue')

  const subs = useMemo(() => {
    const ids = new Set(challenges.filter((c) => c.companyId === company?.id).map((c) => c.id))
    return submissions.filter((s) => ids.has(s.challengeId) && s.status !== 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [challenges, submissions, company])

  const groups: Record<Tab, ChallengeSubmission[]> = {
    queue: subs.filter((s) => s.status === 'submitted' || s.status === 'under-review'),
    revision: subs.filter((s) => s.status === 'revision-requested'),
    certificates: subs.filter((s) => s.status === 'accepted' && !certificates.some((c) => c.submissionId === s.id)),
    decided: subs.filter((s) => s.status === 'accepted' || s.status === 'rejected'),
  }
  const bestScore = (s: ChallengeSubmission) => Math.max(0, ...attempts.filter((a) => a.engineerId === s.engineerId && a.challengeId === s.challengeId).map((a) => a.score))

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`${user?.name} · ${company?.name}`} title="Review queue" description="Evaluate submissions for your company’s challenges. Decisions update the engineer’s dashboard instantly." />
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
      {groups[tab].length === 0 ? (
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
              {groups[tab].map((s) => {
                const e = engineers.get(s.engineerId)
                return (
                  <TableRow key={s.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={e?.fullName ?? '?'} color={e?.avatarColor} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{e?.fullName}</div>
                          <div className="truncate text-xs text-muted-foreground">{e?.specialization}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-56 truncate">{chMap.get(s.challengeId)?.title}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{bestScore(s)}%</TableCell>
                    <TableCell><SubmissionBadge status={s.status} /></TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{timeAgo(s.updatedAt)}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button asChild size="sm" variant={tab === 'queue' || tab === 'certificates' ? 'default' : 'outline'}>
                        <Link to={`/reviewer/submissions/${s.id}`}>{tab === 'queue' ? 'Review' : tab === 'certificates' ? 'Approve' : 'Open'}</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
