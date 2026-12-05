import { Check, Loader2, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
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

export function SourceTag({ source, model, reason, demo = false, className }: { source: 'ai' | 'rules'; model?: string; reason?: string; demo?: boolean; className?: string }) {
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
          {source === 'ai' ? (demo ? 'AI · demo' : 'AI') : 'rules'}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {source === 'ai' && demo
          ? 'Synthetic demo model: trained on generated data for this local demo, not on real engineers. Treat it as a preview of the AI, not as evidence. A human decides.'
          : source === 'ai'
          ? `Machine-learning model${model ? ` ${model}` : ''}, combined with eligibility rules. A suggestion only; a human decides. A match score is not a probability of being hired.`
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
export function ApiMatchPanel({ score, source, demo = false, reasons, missing, eligible, note }: { score: number; source: 'ai' | 'rules'; demo?: boolean; reasons: string[]; missing: string[]; eligible: boolean; note: string }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <MatchRing score={score} size={58} />
        <div>
          <div className="flex items-center gap-2 font-semibold">
            Match score <SourceTag source={source} demo={demo} />
          </div>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
      </div>
      <MatchReasons reasons={reasons} missing={missing} eligible={eligible} max={reasons.length} />
      <p className="text-[11px] text-muted-foreground">Name, location, university and biography are never used for matching. A match score is not a probability of being hired.</p>
    </div>
  )
}
