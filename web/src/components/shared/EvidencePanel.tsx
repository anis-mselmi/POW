import { AlertTriangle, ExternalLink } from 'lucide-react'
import type { EvidenceCheck, FigmaEvidenceResult, PrEvidenceResult } from '@/types'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { isLive } from '@/services/api'

type Tone = 'good' | 'warn' | 'bad' | 'neutral'
const TONE: Record<Tone, string> = { good: 'bg-teal text-teal-foreground', warn: 'bg-warning text-white', bad: 'bg-destructive text-white', neutral: 'border border-foreground/30 text-foreground' }

const PR_AUTHORSHIP: Record<PrEvidenceResult['authorship'], [string, Tone]> = {
  'opened-by-connected-account': ['Opened by submitter’s OAuth-connected GitHub account', 'good'],
  'author-mismatch': ['Opened by a different GitHub account than the submitter’s', 'bad'],
  'unverified-no-connected-account': ['Authorship unverified — submitter has no connected GitHub account', 'warn'],
  'unknown-inaccessible': ['Not accessible — could not be checked', 'warn'],
}

const FIGMA_AUTHORSHIP: Record<FigmaEvidenceResult['authorship'], [string, Tone]> = {
  'connected-account-saved-versions': ['Submitter’s connected account saved versions of this file (partial evidence)', 'good'],
  'unverified-authorship': ['File accessible, authorship unverified', 'warn'],
  'figma-not-connected': ['Figma not connected — file not checked', 'neutral'],
  'unknown-inaccessible': ['File not accessible to the submitter’s Figma account', 'warn'],
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="leader" />
      <span className="text-right font-medium">{v}</span>
    </div>
  )
}

function PrCard({ r }: { r: PrEvidenceResult }) {
  const [label, tone] = PR_AUTHORSHIP[r.authorship]
  return (
    <div className="space-y-2.5 rounded-lg border border-foreground/15 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow text-foreground">GitHub pull request</span>
        <span className={cn('rounded-[3px] px-1.5 py-[3px] text-[11px] font-semibold leading-none', TONE[tone])}>{label}</span>
      </div>
      <a href={r.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all font-mono text-xs underline underline-offset-2">
        {r.repository}#{r.number} <ExternalLink className="size-3" />
      </a>
      {r.title && <p className="text-sm">{r.title}</p>}
      <div className="space-y-1">
        <Row k="Accessible" v={r.accessible ? 'yes' : 'no'} />
        {r.author && <Row k="PR author" v={`@${r.author.login}`} />}
        {r.connectedAccount && <Row k="Submitter’s GitHub" v={`@${r.connectedAccount.login}`} />}
        {r.repoMatchesChallenge !== null && <Row k="Repository matches challenge" v={r.repoMatchesChallenge ? 'yes' : `no (expected ${r.expectedRepository})`} />}
        {r.state && <Row k="State" v={r.merged ? `merged ${r.mergedAt ? formatDateTime(r.mergedAt) : ''}` : r.state} />}
        {r.reviews && <Row k="Reviews" v={`${r.reviews.approved} approved · ${r.reviews.changesRequested} changes requested`} />}
        {r.commits && <Row k="Commits" v={`${r.commits.total}${r.commits.byConnectedAccount !== null ? ` · ${r.commits.byConnectedAccount} by submitter` : ''}`} />}
        <Row k="Checked" v={`${formatDateTime(r.checkedAt)} · ${r.tokenUsed.replace(/-/g, ' ')}`} />
      </div>
      <p className="text-xs text-muted-foreground">{r.accessNote}</p>
      <ul className="list-inside list-disc text-xs text-muted-foreground">{r.statements.map((s) => <li key={s}>{s}</li>)}</ul>
    </div>
  )
}

function FigmaCard({ r }: { r: FigmaEvidenceResult }) {
  const [label, tone] = FIGMA_AUTHORSHIP[r.authorship]
  return (
    <div className="space-y-2.5 rounded-lg border border-foreground/15 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow text-foreground">Figma file</span>
        <span className={cn('rounded-[3px] px-1.5 py-[3px] text-[11px] font-semibold leading-none', TONE[tone])}>{label}</span>
      </div>
      <div className="space-y-1">
        {r.fileName && <Row k="File" v={r.fileName} />}
        {r.lastTouchedAt && <Row k="Last modified" v={formatDateTime(r.lastTouchedAt)} />}
        {r.versionCount !== null && <Row k="Saved versions" v={`${r.versionCount}${r.contributorVersions !== null ? ` · ${r.contributorVersions} by submitter` : ''}`} />}
        <Row k="Checked" v={formatDateTime(r.checkedAt)} />
      </div>
      <p className="text-xs text-muted-foreground">{r.accessNote}</p>
      <ul className="list-inside list-disc text-xs text-muted-foreground">{r.statements.map((s) => <li key={s}>{s}</li>)}</ul>
    </div>
  )
}

export function EvidencePanel({ checks }: { checks?: EvidenceCheck[] }) {
  if (!checks || checks.length === 0) {
    return (
      <p className="border-l-[3px] border-foreground/20 pl-3 text-sm text-muted-foreground">
        {isLive ? 'No server-side evidence check recorded for this submission (submitted without a live session, or before checks existed).' : 'Demo mode: evidence links are not checked against GitHub or Figma.'}
      </p>
    )
  }
  return (
    <div className="space-y-3">
      {checks.map((c, i) =>
        c.kind === 'github-pr' ? (
          <PrCard key={i} r={c.result} />
        ) : c.kind === 'figma-file' ? (
          <FigmaCard key={i} r={c.result} />
        ) : (
          <div key={i} className="flex items-start gap-2 rounded-lg border border-destructive/40 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <div className="font-medium">Check failed for {c.url}</div>
              <div className="text-muted-foreground">{c.message}</div>
            </div>
          </div>
        ),
      )}
      <p className="text-xs text-muted-foreground">Evidence checks inform the review; they never replace it.</p>
    </div>
  )
}
