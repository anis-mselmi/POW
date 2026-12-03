import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, ArchiveRestore, Eye, FilePlus2, FolderOpen, MoreHorizontal, Pencil, Rocket } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount, useMyCompany } from '@/hooks/use-session'
import { CATEGORY_LABEL, formatDate } from '@/lib/format'
import type { ChallengeStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyState, PageHeader } from '@/components/shared/Blocks'
import { ChallengeStatusBadge, DifficultyBadge } from '@/components/shared/Pill'

type Tab = 'all' | ChallengeStatus

export default function ManageChallengesPage() {
  const company = useMyCompany()
  const challenges = useAppStore((s) => s.challenges)
  const submissions = useAppStore((s) => s.submissions)
  const setStatus = useAppStore((s) => s.setChallengeStatus)
  const applicants = useApplicantCount()
  const [tab, setTab] = useState<Tab>('all')

  const mine = useMemo(() => challenges.filter((c) => c.companyId === company?.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [challenges, company])
  const shown = tab === 'all' ? mine : mine.filter((c) => c.status === tab)

  const change = (id: string, status: ChallengeStatus, msg: string) => {
    const res = setStatus(id, status)
    if (res.ok) toast.success(msg)
    else toast.error(res.error)
  }

  return (
    <div>
      <PageHeader
        eyebrow={company?.name}
        title="Manage challenges"
        description="Edit, publish and archive your challenges. Published challenges appear in the marketplace immediately."
        actions={<Button asChild><Link to="/company/challenges/new"><FilePlus2 /> Create challenge</Link></Button>}
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mb-4">
        <TabsList>
          {(['all', 'published', 'draft', 'archived'] as Tab[]).map((t) => (
            <TabsTrigger key={t} value={t} className="capitalize">
              {t} <span className="ml-1 text-xs text-muted-foreground">{t === 'all' ? mine.length : mine.filter((c) => c.status === t).length}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {shown.length === 0 ? (
        <EmptyState icon={FolderOpen} title="Nothing here yet" description="Create a challenge to start receiving qualified applicants." action={<Button asChild><Link to="/company/challenges/new">Create challenge</Link></Button>} />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Challenge</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Difficulty</TableHead>
                <TableHead className="text-right">Applicants</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Submissions</TableHead>
                <TableHead className="hidden lg:table-cell">Deadline</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="max-w-xs pl-5">
                    <Link to={`/challenges/${c.id}`} className="block truncate font-medium hover:underline">{c.title}</Link>
                    <div className="text-xs text-muted-foreground">{CATEGORY_LABEL[c.category]} · {c.technologies.slice(0, 3).join(', ')}</div>
                  </TableCell>
                  <TableCell><ChallengeStatusBadge status={c.status} /></TableCell>
                  <TableCell className="hidden md:table-cell"><DifficultyBadge difficulty={c.difficulty} /></TableCell>
                  <TableCell className="text-right tabular-nums">{applicants(c)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{submissions.filter((s) => s.challengeId === c.id && s.status !== 'draft').length}</TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{formatDate(c.deadline)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.title}`}><MoreHorizontal /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild><Link to={`/challenges/${c.id}`}><Eye /> View</Link></DropdownMenuItem>
                        <DropdownMenuItem asChild><Link to={`/company/challenges/${c.id}/edit`}><Pencil /> Edit</Link></DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {c.status === 'draft' && <DropdownMenuItem onSelect={() => change(c.id, 'published', 'Challenge published to the marketplace')}><Rocket /> Publish</DropdownMenuItem>}
                        {c.status === 'published' && <DropdownMenuItem onSelect={() => change(c.id, 'archived', 'Challenge archived')}><Archive /> Archive</DropdownMenuItem>}
                        {c.status === 'archived' && <DropdownMenuItem onSelect={() => change(c.id, 'published', 'Challenge restored')}><ArchiveRestore /> Restore & publish</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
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
