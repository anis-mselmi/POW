import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Award, BadgeCheck, Ban, Building2, CheckCircle2, Clock, Flag, Gavel, Scale, Search, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap, useEngineerMap } from '@/hooks/use-session'
import { formatDate, timeAgo } from '@/lib/format'
import type { Report, ReportStatus, VerificationStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { isLive } from '@/services/api'
import { AuditTrail, LiveAdminGate, LiveFraudMonitor, LiveVerificationQueue } from './LiveAdmin'
import { DemoRiskScan } from './DemoRiskScan'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CompanyAvatar, UserAvatar, VerificationBadge } from '@/components/shared/Avatars'
import { EmptyState, KpiCard, PageHeader, PrototypeNotice, SectionTitle } from '@/components/shared/Blocks'
import { Pill, ReportStatusBadge, SubmissionBadge } from '@/components/shared/Pill'

const TYPE_LABEL: Record<Report['type'], string> = { challenge: 'Challenge', user: 'User / company', dispute: 'Dispute', 'company-verification': 'Verification' }
const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--popover-foreground)' }

function ResolveDialog({ report, onClose }: { report?: Report; onClose: () => void }) {
  const update = useAppStore((s) => s.updateReportStatus)
  const [status, setStatus] = useState<ReportStatus>('resolved')
  const [note, setNote] = useState('')
  const submit = () => {
    if (!report) return
    const res = update(report.id, status, note.trim() || undefined)
    if (res.ok) toast.success(`Report marked ${status}`)
    else toast.error(res.error)
    setNote('')
    onClose()
  }
  return (
    <Dialog open={!!report} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Moderate report</DialogTitle>
          <DialogDescription>{report?.targetLabel} — {report?.reason}</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{report?.details}</p>
        <div className="space-y-3">
          <Select value={status} onValueChange={(v) => setStatus(v as ReportStatus)}>
            <SelectTrigger className="w-full" aria-label="New status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="investigating">Investigating</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
              <SelectItem value="dismissed">Dismissed</SelectItem>
            </SelectContent>
          </Select>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Resolution note (visible to the reporter)…" aria-label="Resolution note" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}><Gavel /> Apply decision</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function AdminDashboard() {
  const reports = useAppStore((s) => s.reports)
  const companiesList = useAppStore((s) => s.companies)
  const challenges = useAppStore((s) => s.challenges)
  const submissions = useAppStore((s) => s.submissions)
  const certificates = useAppStore((s) => s.certificates)
  const setVerification = useAppStore((s) => s.setCompanyVerification)
  const update = useAppStore((s) => s.updateReportStatus)
  const companies = useCompanyMap()
  const engineers = useEngineerMap()
  const chMap = useChallengeMap()
  const [resolving, setResolving] = useState<Report>()

  const d = useMemo(() => {
    const open = reports.filter((r) => r.status === 'open' || r.status === 'investigating')
    const byType = (Object.keys(TYPE_LABEL) as Report['type'][]).map((t, i) => ({ name: TYPE_LABEL[t], value: reports.filter((r) => r.type === t).length, color: `var(--chart-${i + 1})` })).filter((x) => x.value > 0)
    const awaitingCert = submissions.filter((s) => s.status === 'accepted' && !certificates.some((c) => c.submissionId === s.id))
    const overEffort = challenges.filter((c) => c.maxEffortHours > 16 && c.status === 'published')
    return { open, byType, awaitingCert, overEffort, pendingVerification: companiesList.filter((c) => c.verification === 'pending' || c.verification === 'unverified') }
  }, [reports, submissions, certificates, challenges, companiesList])

  const verify = (id: string, status: VerificationStatus) => {
    const res = setVerification(id, status)
    if (res.ok) toast.success(`${companies.get(id)?.name} marked ${status}`)
    else toast.error(res.error)
  }

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Platform admin" title="Trust & Safety" description="Live tabs act on real records through the API with server-side authorization. Demo tabs moderate the fictional dataset in this browser." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard index={0} label="Open reports" value={d.open.length} icon={Flag} tone="rose" />
        <KpiCard index={1} label="Verification requests" value={d.pendingVerification.length} icon={Building2} tone="amber" />
        <KpiCard index={2} label="Certificates issued" value={certificates.length} icon={Award} tone="teal" hint={`${d.awaitingCert.length} awaiting reviewer approval`} />
        <KpiCard index={3} label="Verified companies" value={companiesList.filter((c) => c.verification === 'verified').length} icon={BadgeCheck} tone="blue" hint={`of ${companiesList.length} total`} />
      </div>

      <Tabs defaultValue={isLive ? 'live-verification' : 'reports'}>
        <TabsList className="h-auto flex-wrap justify-start">
          {isLive && <TabsTrigger value="live-verification">Live · verification queue</TabsTrigger>}
          {isLive && <TabsTrigger value="live-fraud">Live · fraud monitoring</TabsTrigger>}
          {isLive && <TabsTrigger value="live-audit">Live · audit trail</TabsTrigger>}
          <TabsTrigger value="risk-scan">Risk indicators (demo data)</TabsTrigger>
          <TabsTrigger value="reports">Demo · reports</TabsTrigger>
          <TabsTrigger value="verification">Demo · companies</TabsTrigger>
          <TabsTrigger value="certificates">Demo · certificates</TabsTrigger>
          <TabsTrigger value="policies">Policies</TabsTrigger>
        </TabsList>

        <TabsContent value="live-verification" className="mt-4"><LiveAdminGate><LiveVerificationQueue /></LiveAdminGate></TabsContent>
        <TabsContent value="live-fraud" className="mt-4"><LiveAdminGate><LiveFraudMonitor /></LiveAdminGate></TabsContent>
        <TabsContent value="live-audit" className="mt-4"><LiveAdminGate><AuditTrail /></LiveAdminGate></TabsContent>
        <TabsContent value="risk-scan" className="mt-4"><DemoRiskScan /></TabsContent>

        <TabsContent value="reports" className="mt-4 space-y-6">
          <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
            <Card className="overflow-hidden p-0">
              {reports.length === 0 ? (
                <EmptyState icon={Flag} title="No reports" className="m-4" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Report</TableHead>
                      <TableHead className="hidden md:table-cell">Type</TableHead>
                      <TableHead className="hidden lg:table-cell">Reporter</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="max-w-xs pl-5">
                          <div className="truncate font-medium">{r.targetLabel}</div>
                          <div className="truncate text-xs text-muted-foreground">{r.reason} · {timeAgo(r.createdAt)}</div>
                          {r.resolutionNote && <div className="truncate text-xs text-muted-foreground">↳ {r.resolutionNote}</div>}
                        </TableCell>
                        <TableCell className="hidden md:table-cell"><Pill>{TYPE_LABEL[r.type]}</Pill></TableCell>
                        <TableCell className="hidden text-sm lg:table-cell">{r.reporterName}</TableCell>
                        <TableCell><ReportStatusBadge status={r.status} /></TableCell>
                        <TableCell className="pr-5 text-right">
                          <div className="flex justify-end gap-1">
                            {r.status === 'open' && <Button size="sm" variant="ghost" onClick={() => { const res = update(r.id, 'investigating'); if (res.ok) toast('Marked as investigating') }}><Search /> Investigate</Button>}
                            {(r.status === 'open' || r.status === 'investigating') && <Button size="sm" variant="outline" onClick={() => setResolving(r)}>Decide</Button>}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
            <Card className="gap-2 p-5">
              <SectionTitle title="Reports by type" className="mb-0" />
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={d.byType} dataKey="value" nameKey="name" innerRadius={42} outerRadius={70} paddingAngle={3} stroke="var(--card)">
                      {d.byType.map((x) => <Cell key={x.name} fill={x.color} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-1 text-sm">
                {d.byType.map((x) => <li key={x.name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: x.color }} /> {x.name} <span className="ml-auto tabular-nums text-muted-foreground">{x.value}</span></li>)}
              </ul>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="verification" className="mt-4">
          <Card className="overflow-hidden p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Company</TableHead>
                  <TableHead className="hidden md:table-cell">Industry</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right pr-5">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companiesList.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-2.5">
                        <CompanyAvatar company={c} size="sm" />
                        <div>
                          <Link to={`/companies/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                          <div className="text-xs text-muted-foreground">{c.location}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{c.industry}</TableCell>
                    <TableCell><VerificationBadge status={c.verification} showLabel /></TableCell>
                    <TableCell className="pr-5 text-right">
                      <div className="flex justify-end gap-1">
                        {c.verification !== 'verified' && <Button size="sm" variant="outline" onClick={() => verify(c.id, 'verified')}><ShieldCheck /> Approve</Button>}
                        {c.verification === 'pending' && <Button size="sm" variant="ghost" onClick={() => verify(c.id, 'unverified')}><XCircle /> Reject</Button>}
                        {c.verification !== 'suspended' ? (
                          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => verify(c.id, 'suspended')}><Ban /> Suspend</Button>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => verify(c.id, 'pending')}><Clock /> Reinstate</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <PrototypeNotice className="mt-4">Verification badges are set manually by the demo admin. No business registry, domain or identity checks are performed.</PrototypeNotice>
        </TabsContent>

        <TabsContent value="certificates" className="mt-4 space-y-6">
          <section>
            <SectionTitle title="Accepted contributions awaiting reviewer approval" />
            <Card className="gap-0 divide-y p-0">
              {d.awaitingCert.length === 0 && <EmptyState icon={CheckCircle2} title="No certificates pending" className="m-4" />}
              {d.awaitingCert.map((s) => (
                <div key={s.id} className="flex items-center gap-3 p-4 text-sm">
                  <UserAvatar name={engineers.get(s.engineerId)?.fullName ?? '?'} color={engineers.get(s.engineerId)?.avatarColor} size="sm" />
                  <span className="flex-1">{engineers.get(s.engineerId)?.fullName} — {chMap.get(s.challengeId)?.title}</span>
                  <SubmissionBadge status={s.status} />
                </div>
              ))}
            </Card>
          </section>
          <section>
            <SectionTitle title="Issued certificates" />
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader><TableRow><TableHead className="pl-5">ID</TableHead><TableHead>Recipient</TableHead><TableHead className="hidden md:table-cell">Issuer</TableHead><TableHead className="hidden md:table-cell">Approved by</TableHead><TableHead>Issued</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...certificates].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="pl-5 font-mono text-xs"><Link to={`/verify/${c.id}`} className="text-primary hover:underline">{c.id}</Link></TableCell>
                      <TableCell>{engineers.get(c.engineerId)?.fullName}</TableCell>
                      <TableCell className="hidden md:table-cell">{companies.get(c.companyId)?.name}</TableCell>
                      <TableCell className="hidden md:table-cell">{c.reviewerName}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDate(c.issuedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>
        </TabsContent>

        <TabsContent value="policies" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {[
              { icon: Scale, title: 'Effort limits', text: 'Challenges must declare a maximum effort (hard cap 40h). Engineers can report challenges that exceed their stated scope.', extra: `${d.overEffort.length} published challenge(s) above 16h flagged for spot checks.` },
              { icon: ShieldCheck, title: 'Compensation transparency', text: 'Every challenge shows compensation type and amount up front. Only open-source challenges may be unpaid.' },
              { icon: ShieldAlert, title: 'Hiring opportunity labels', text: 'Hiring challenges must link to a recruitment opportunity. Passing a quiz never counts as a hiring decision.' },
              { icon: Award, title: 'Certificate approval', text: 'Certificates require an accepted contribution plus explicit approval by a reviewer from the issuing company.' },
            ].map((p) => (
              <Card key={p.title} className="gap-2 p-5">
                <div className="flex items-center gap-2 font-semibold"><p.icon className="size-4 text-primary" /> {p.title}</div>
                <p className="text-sm text-muted-foreground">{p.text}</p>
                {p.extra && <p className="text-xs text-amber-700 dark:text-amber-300">{p.extra}</p>}
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
      <ResolveDialog report={resolving} onClose={() => setResolving(undefined)} />
    </div>
  )
}
