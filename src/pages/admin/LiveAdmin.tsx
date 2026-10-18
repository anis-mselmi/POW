import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { isLive } from '@/services/api'
import { useLiveSession } from '@/services/live-session'
import { adminApi, type AuditEntry, type FlagStatus, type FraudFlag, type LiveReport, type QueueRow } from '@/services/admin'
import { STATUS_COPY } from '@/services/verification'
import { formatDateTime, timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, SectionTitle } from '@/components/shared/Blocks'
import { LiveVerificationBadge } from '@/components/shared/Avatars'
import { CheckList } from '@/components/shared/CheckList'
import { Pill } from '@/components/shared/Pill'

export function LiveAdminGate({ children }: { children: ReactNode }) {
  const user = useLiveSession((s) => s.user)
  const ready = useLiveSession((s) => s.ready)
  if (!isLive) return <EmptyState title="Live mode required" description="Real verification requests, fraud flags and audit logs live in the backend. This build runs in demo mode." />
  if (!ready) return null
  if (!user) return <EmptyState title="Sign in to a live admin account" description="Sensitive actions are authorized by the server, not by the demo role switcher." action={<Button asChild><Link to="/account">Open live account</Link></Button>} />
  if (user.role !== 'admin') return <EmptyState title="Administrator account required" description={`${user.email} is a live ${user.role}. Admin rights come from the server's ADMIN_EMAILS setting.`} />
  return <>{children}</>
}

const riskTone = (r: string) => (r === 'high' ? 'red' : r === 'medium' ? 'amber' : 'neutral') as 'red' | 'amber' | 'neutral'

type CompanyDetail = Awaited<ReturnType<typeof adminApi.company>>

function CompanyReview({ companyId, onClose, onDecided }: { companyId: string | null; onClose: () => void; onDecided: () => void }) {
  const [loaded, setLoaded] = useState<{ id: string; detail: CompanyDetail } | null>(null)
  const d = loaded && loaded.id === companyId ? loaded.detail : null
  const [decision, setDecision] = useState<'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED'>('MORE_INFORMATION_REQUIRED')
  const [note, setNote] = useState('')
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!companyId) return
    adminApi.company(companyId).then((detail) => setLoaded({ id: companyId, detail })).catch((e: Error) => toast.error(e.message))
  }, [companyId])

  const pending = d?.requests.find((r) => r.status === 'PENDING_REVIEW')
  const failed = pending?.checks.filter((c) => c.status === 'fail') ?? []

  const submit = async () => {
    if (!pending) return
    setBusy(true)
    try {
      await adminApi.decide(pending.id, { decision, note, acknowledgeFailedChecks: ack })
      toast.success(`Decision recorded: ${STATUS_COPY[decision].label}`)
      onDecided()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!companyId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="text-2xl">{d?.company.legal_name ?? 'Loading…'}</SheetTitle>
          <SheetDescription>{d ? `${d.company.owner_name} · ${d.company.owner_email}` : ''}</SheetDescription>
        </SheetHeader>
        {!d ? (
          <Loader2 className="mx-auto size-5 animate-spin" />
        ) : (
          <div className="space-y-6 px-4 pb-8">
            <LiveVerificationBadge status={d.company.status} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                ['Country', d.company.country],
                ['Registration no.', d.company.registration_number ?? '—'],
                ['Website', d.company.website],
                ['Email domain', d.company.email_domain],
                ['Address', d.company.address],
                ['Representative', `${d.company.representative_name} (${d.company.representative_role})`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="eyebrow">{k}</dt>
                  <dd className="mt-0.5 break-words">{v}</dd>
                </div>
              ))}
            </dl>
            <section>
              <SectionTitle title="Documents" />
              {d.evidence.length === 0 && <p className="text-sm text-muted-foreground">None</p>}
              <ul className="space-y-1.5 text-sm">
                {d.evidence.map((e) => (
                  <li key={e.id} className="flex items-center gap-2">
                    <a href={`/api/evidence/${e.id}/download`} className="inline-flex min-w-0 items-center gap-1.5 underline underline-offset-2">
                      <Download className="size-3.5" /> <span className="truncate">{e.file_name}</span>
                    </a>
                    <span className="font-mono text-[10.5px] text-muted-foreground">{e.kind} · {e.mime} · {Math.round(e.size_bytes / 1024)} KB · sha256 {e.sha256.slice(0, 10)}…</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-muted-foreground">Downloads are access-controlled and recorded in the audit log.</p>
            </section>
            {d.requests.map((r) => (
              <section key={r.id}>
                <SectionTitle title={`Request · ${STATUS_COPY[r.status].label}`} action={<span className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>} />
                <CheckList checks={r.checks} />
                {r.admin_note && <p className="mt-2 text-sm text-muted-foreground">Decision note{r.reviewer_name ? ` (${r.reviewer_name})` : ''}: {r.admin_note}</p>}
              </section>
            ))}
            {d.flags.length > 0 && (
              <section>
                <SectionTitle title="Risk flags" />
                {d.flags.map((f) => (
                  <p key={f.id} className="text-sm">
                    <Pill tone={riskTone(f.risk)}>{f.risk}</Pill> <span className="font-mono text-xs">{f.rule}</span> — {f.reason}
                  </p>
                ))}
              </section>
            )}
            {pending ? (
              <section className="space-y-3 rounded-lg border border-foreground/20 p-4">
                <SectionTitle title="Decision" className="mb-0" />
                <div className="grid grid-cols-3 gap-2">
                  {(['VERIFIED', 'MORE_INFORMATION_REQUIRED', 'REJECTED'] as const).map((x) => (
                    <button key={x} onClick={() => setDecision(x)} className={cn('rounded-[3px] border px-2 py-2 text-xs font-semibold', decision === x ? 'border-foreground bg-foreground text-background' : 'hover:bg-accent')}>
                      {STATUS_COPY[x].label}
                    </button>
                  ))}
                </div>
                <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reasoning, what was checked manually (e.g. registration number against the official registry)…" aria-label="Decision note" />
                {decision === 'VERIFIED' && failed.length > 0 && (
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="mt-0.5" />
                    <span>I reviewed the failed checks ({failed.map((c) => c.label).join(', ')}) and justify approval in the note.</span>
                  </label>
                )}
                <Button onClick={submit} disabled={busy} className="w-full">
                  {busy && <Loader2 className="animate-spin" />} Record decision
                </Button>
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">No pending request to decide.</p>
            )}
            <section>
              <SectionTitle title="History" />
              <ul className="space-y-1 text-xs">
                {d.history.map((h) => (
                  <li key={h.id} className="flex gap-2">
                    <span className="w-28 shrink-0 text-muted-foreground">{formatDateTime(h.created_at)}</span>
                    <span className="font-mono">{h.action}</span>
                    <span className="text-muted-foreground">{h.actor_name ?? 'system'}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

export function LiveVerificationQueue() {
  const [rows, setRows] = useState<QueueRow[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(() => adminApi.queue().then((r) => setRows(r.companies)).catch((e: Error) => toast.error(e.message)), [])
  useEffect(() => {
    void load()
  }, [load])
  if (!rows) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
  return (
    <>
      {rows.length === 0 ? (
        <EmptyState title="No live companies yet" description="Companies appear here after they create a live account and save their details." />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Checks</TableHead>
                <TableHead className="hidden md:table-cell">Submitted</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const fails = r.checks?.filter((c) => c.status === 'fail').length ?? 0
                return (
                  <TableRow key={r.id}>
                    <TableCell className="pl-5">
                      <div className="font-medium">{r.legal_name}</div>
                      <div className="text-xs text-muted-foreground">{r.country} · {r.owner_email}</div>
                    </TableCell>
                    <TableCell><LiveVerificationBadge status={r.status} /></TableCell>
                    <TableCell className="hidden md:table-cell">{r.checks ? (fails ? <Pill tone="red">{fails} failed</Pill> : <Pill tone="teal">no failures</Pill>) : '—'}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{r.submitted_at ? timeAgo(r.submitted_at) : 'not submitted'}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button size="sm" variant={r.status === 'PENDING_REVIEW' ? 'default' : 'outline'} onClick={() => setOpen(r.id)}>
                        {r.status === 'PENDING_REVIEW' ? 'Review' : 'Open'}
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <CompanyReview companyId={open} onClose={() => setOpen(null)} onDecided={() => void load()} />
    </>
  )
}

function FlagRow({ f, onChanged }: { f: FraudFlag; onChanged: () => void }) {
  const [note, setNote] = useState('')
  const act = (status: FlagStatus) =>
    adminApi
      .updateFlag(f.id, status, note)
      .then(() => {
        toast.success(`Flag marked ${status}`)
        onChanged()
      })
      .catch((e: Error) => toast.error(e.message))
  return (
    <div className="space-y-2 border-b border-foreground/10 p-4 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={riskTone(f.risk)}>{f.risk} risk</Pill>
        <span className="font-mono text-xs">{f.rule}</span>
        <Pill>{f.status}</Pill>
        <span className="text-xs text-muted-foreground">
          {f.subject_type} {f.subject_email ? `· ${f.subject_email}` : `· ${f.subject_id.slice(0, 40)}`}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">{timeAgo(f.created_at)}</span>
      </div>
      <p className="text-sm">{f.reason}</p>
      {Object.keys(f.evidence).length > 0 && <pre className="overflow-x-auto rounded-[3px] bg-muted p-2 font-mono text-[11px]">{JSON.stringify(f.evidence, null, 2)}</pre>}
      {f.appeal_text && <p className="border-l-[3px] border-marker pl-3 text-sm">Appeal: {f.appeal_text}</p>}
      {f.resolution_note && <p className="text-xs text-muted-foreground">Resolution{f.reviewer_name ? ` by ${f.reviewer_name}` : ''}: {f.resolution_note}</p>}
      {(f.status === 'open' || f.status === 'investigating') && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Textarea rows={1} className="min-h-9" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Investigation note (required to confirm or dismiss)" aria-label="Investigation note" />
          <div className="flex gap-1.5">
            {f.status === 'open' && <Button size="sm" variant="outline" onClick={() => act('investigating')}>Investigate</Button>}
            <Button size="sm" variant="outline" onClick={() => act('dismissed')}>Dismiss</Button>
            <Button size="sm" onClick={() => act('confirmed')}>Confirm</Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function LiveFraudMonitor() {
  const [flags, setFlags] = useState<FraudFlag[] | null>(null)
  const [reports, setReports] = useState<LiveReport[] | null>(null)
  const load = useCallback(() => {
    adminApi.flags().then((r) => setFlags(r.flags)).catch((e: Error) => toast.error(e.message))
    adminApi.reports().then((r) => setReports(r.reports)).catch(() => setReports([]))
  }, [])
  useEffect(() => {
    load()
  }, [load])
  return (
    <div className="space-y-6">
      <p className="border-l-[3px] border-foreground/30 pl-3 text-sm text-muted-foreground">
        Flags are transparent rule-based indicators. They never suspend or ban anyone automatically — confirming a flag records a human finding; any enforcement is a separate decision.
      </p>
      <section>
        <SectionTitle title={`Risk flags${flags ? ` (${flags.filter((f) => f.status === 'open' || f.status === 'investigating').length} open)` : ''}`} />
        <Card className="gap-0 p-0">
          {!flags ? <Loader2 className="m-4 size-5 animate-spin" /> : flags.length === 0 ? <EmptyState title="No flags" className="m-4" /> : flags.map((f) => <FlagRow key={f.id} f={f} onChanged={load} />)}
        </Card>
      </section>
      <section>
        <SectionTitle title="Abuse reports" />
        <Card className="gap-0 p-0">
          {!reports ? null : reports.length === 0 ? (
            <EmptyState title="No live reports" className="m-4" />
          ) : (
            reports.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 border-b border-foreground/10 p-4 text-sm last:border-0">
                <Pill>{r.status}</Pill>
                <span className="font-medium">{r.reason}</span>
                <span className="text-muted-foreground">{r.target_type}:{r.target_id.slice(0, 24)} · by {r.reporter_email}</span>
                <span className="w-full text-muted-foreground">{r.details}</span>
                {r.status !== 'resolved' && r.status !== 'dismissed' && (
                  <div className="flex gap-1.5">
                    {(['investigating', 'resolved', 'dismissed'] as const).map((s) => (
                      <Button key={s} size="xs" variant="outline" onClick={() => adminApi.updateReport(r.id, s, '').then(load).catch((e: Error) => toast.error(e.message))}>
                        {s}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </Card>
      </section>
    </div>
  )
}

export function AuditTrail() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  useEffect(() => {
    adminApi.audit().then((r) => setEntries(r.entries)).catch((e: Error) => toast.error(e.message))
  }, [])
  if (!entries) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
  return (
    <Card className="overflow-hidden p-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">When</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Action</TableHead>
            <TableHead className="hidden md:table-cell">Subject</TableHead>
            <TableHead className="hidden lg:table-cell">Details</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="whitespace-nowrap pl-5 text-xs text-muted-foreground">{formatDateTime(e.created_at)}</TableCell>
              <TableCell className="text-sm">{e.actor_email ?? 'system'}</TableCell>
              <TableCell className="font-mono text-xs">{e.action}</TableCell>
              <TableCell className="hidden max-w-40 truncate font-mono text-[11px] text-muted-foreground md:table-cell">{e.subject_type ? `${e.subject_type}:${e.subject_id}` : '—'}</TableCell>
              <TableCell className="hidden max-w-72 truncate font-mono text-[11px] text-muted-foreground lg:table-cell">{JSON.stringify(e.details)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}
