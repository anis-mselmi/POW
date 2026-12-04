import { Check, Loader2, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UnifiedMatch } from '@/services/matching'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function MatchRing({ score, size = 44, className, label }: { score: number; size?: number; className?: string; label?: string }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  const color = score >= 75 ? 'var(--teal)' : score >= 55 ? 'var(--foreground)' : 'var(--warning)'
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }} aria-label={label ?? `${score}% match`} role="img">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={3} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={3} fill="none" strokeLinecap="butt" strokeDasharray={c} strokeDashoffset={c - (score / 100) * c} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono font-semibold tabular-nums" style={{ fontSize: Math.max(11, Math.round(size * 0.24)) }}>
        {score}
      </span>
    </div>
  )
}

export function SourceTag({ source, model, reason, className }: { source: 'ai' | 'rules'; model?: string; reason?: string; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            'inline-flex items-center rounded-[2px] px-1 py-px font-mono text-[9.5px] font-medium uppercase leading-none tracking-wider',
            source === 'ai' ? 'bg-foreground text-background' : 'border border-dashed border-foreground/35 text-muted-foreground',
            className,
          )}
        >
          {source === 'ai' ? 'AI' : 'rules'}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {source === 'ai'
          ? `Semantic match from ${model ?? 'an embedding model'} combined with eligibility, difficulty and interest rules. A match score is not a probability of being hired.`
          : `Rule-based fallback (keyword overlap + weights), not machine learning${reason ? ` — ${reason}` : ''}.`}
      </TooltipContent>
    </Tooltip>
  )
}

export function MatchPending({ size = 42 }: { size?: number }) {
  return (
    <div className="grid shrink-0 place-items-center rounded-full border border-dashed border-foreground/25" style={{ width: size, height: size }} aria-label="Computing match">
      <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
    </div>
  )
}

const EVIDENCE_LABEL = { verified: 'verified evidence', 'demo-record': 'demo record', 'self-declared': 'self-declared' } as const

export function MatchDetails({ match, compact = false, summary, summarySource, fallbackReason }: { match: UnifiedMatch; compact?: boolean; summary?: string; summarySource?: 'llm' | 'template'; fallbackReason?: string }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <MatchRing score={match.score} size={58} />
        <div>
          <div className="flex items-center gap-2 font-semibold">
            Match score <SourceTag source={match.source} model={match.model} reason={fallbackReason} />
          </div>
          <p className="text-xs text-muted-foreground">{match.source === 'ai' ? `Embeddings · ${match.model}` : `Rule-based fallback${fallbackReason ? ` · ${fallbackReason}` : ''}`}</p>
        </div>
      </div>
      {!match.eligible && <p className="border-l-[3px] border-destructive pl-3 text-sm text-destructive">Not eligible: {match.ineligibleReasons.join('; ')}</p>}
      {summary && (
        <div>
          <p className="font-[family-name:var(--font-serif)] text-[17px] italic leading-snug">{summary}</p>
          {summarySource === 'llm' && <p className="mt-1 text-[11px] text-muted-foreground">Written by an LLM from the facts below only, then validated against them.</p>}
        </div>
      )}
      <p className="text-sm leading-relaxed text-foreground/75">{match.explanation}</p>

      {match.relevantSkills && match.relevantSkills.length > 0 ? (
        <div>
          <div className="eyebrow mb-2">Relevant skills · similarity</div>
          <ul className="divide-y divide-foreground/10 border-y border-foreground/15 text-sm">
            {match.relevantSkills.map((s) => (
              <li key={s.name} className="flex items-baseline gap-2 py-1.5">
                <span className={cn('font-medium', s.strength === 'strong' && 'marker')}>{s.name}</span>
                <span className="text-xs text-muted-foreground">{EVIDENCE_LABEL[s.evidence]}</span>
                <span className="leader" />
                <span className="font-mono text-xs tabular-nums">{s.similarity.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <div className="eyebrow mb-2">Matching skills</div>
          <ul className="space-y-1 text-sm">
            {match.matched.length === 0 && <li className="text-muted-foreground">None detected</li>}
            {match.matched.map((m) => (
              <li key={m} className="flex items-center gap-1.5">
                <Check className="size-3.5 text-teal" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <div className="eyebrow mb-2">Listed but not on the profile</div>
        <div className="flex flex-wrap gap-1.5">
          {match.missing.length === 0 && <span className="text-sm text-muted-foreground">No gaps in the listed technologies</span>}
          {match.missing.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-warning/50 px-1.5 py-0.5 text-xs text-warning">
              <Minus className="size-3" aria-hidden /> {m}
            </span>
          ))}
        </div>
      </div>
      {!compact && (
        <div className="space-y-2.5">
          <div className="eyebrow">Score composition</div>
          {match.breakdown.map((b) => (
            <div key={b.label}>
              <div className="mb-1 flex justify-between gap-3 text-xs">
                <span className="text-foreground/70">
                  {b.label} <span className="text-muted-foreground">· {Math.round(b.weight * 100)}%</span>
                </span>
                <span className="font-mono tabular-nums">{b.score}</span>
              </div>
              <div className="h-1 bg-foreground/10">
                <div className="h-1 bg-foreground" style={{ width: `${b.score}%` }} />
              </div>
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">Name, location, university and biography are never used for matching. A match score is not a probability of being hired.</p>
        </div>
      )}
    </div>
  )
}

/** Why a challenge matched (from the predictor's reasons) and which listed skills are missing. */
export function MatchReasons({ reasons, missing, eligible = true, max = 2 }: { reasons: string[]; missing: string[]; eligible?: boolean; max?: number }) {
  if (!eligible) return <p className="text-xs text-destructive">Not eligible: {reasons.join('; ') || 'closed or not published'}</p>
  if (reasons.length === 0 && missing.length === 0) return null
  return (
    <div className="space-y-1.5 text-xs" aria-label="Match reasons">
      {reasons.length > 0 && (
        <ul className="space-y-0.5 text-foreground/75">
          {reasons.slice(0, max).map((r) => (
            <li key={r} className="flex items-start gap-1.5">
              <Check className="mt-0.5 size-3 shrink-0 text-teal" aria-hidden /> {r}
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-muted-foreground">Missing:</span>
          {missing.map((m) => (
            <span key={m} className="inline-flex items-center gap-0.5 rounded-[3px] border border-dashed border-warning/50 px-1 py-px text-warning">
              <Minus className="size-2.5" aria-hidden /> {m}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** The full match explanation from the API: score, AI/Rules label, reasons, missing skills and the relevance note. */
export function ApiMatchPanel({ score, source, reasons, missing, eligible, note }: { score: number; source: 'ai' | 'rules'; reasons: string[]; missing: string[]; eligible: boolean; note: string }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <MatchRing score={score} size={58} />
        <div>
          <div className="flex items-center gap-2 font-semibold">
            Match score <SourceTag source={source} />
          </div>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
      </div>
      <MatchReasons reasons={reasons} missing={missing} eligible={eligible} max={reasons.length} />
      <p className="text-[11px] text-muted-foreground">Name, location, university and biography are never used for matching. A match score is not a probability of being hired.</p>
    </div>
  )
}
