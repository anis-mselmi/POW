import { Check, Lightbulb, Sparkles, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MatchResult } from '@/types'
import { Progress } from '@/components/ui/progress'

export function MatchRing({ score, size = 44, className, label }: { score: number; size?: number; className?: string; label?: string }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  const color = score >= 80 ? 'var(--teal)' : score >= 60 ? 'var(--primary)' : 'var(--warning)'
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }} aria-label={label ?? `${score}% match`} role="img">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={4} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (score / 100) * c} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-semibold tabular-nums" style={{ fontSize: Math.max(11, Math.round(size * 0.22)) }}>{score}%</span>
    </div>
  )
}

export function MatchDetails({ match, compact = false }: { match: MatchResult; compact?: boolean }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <MatchRing score={match.score} size={56} />
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-teal" aria-hidden /> {match.score}% match
          </div>
          <p className="text-xs text-muted-foreground">Prototype recommendation algorithm · deterministic, not ML</p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{match.explanation}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Strong matches</div>
          <ul className="space-y-1">
            {match.matched.length === 0 && <li className="text-sm text-muted-foreground">None yet</li>}
            {match.matched.map((m) => (
              <li key={m} className="flex items-center gap-1.5 text-sm">
                <Check className="size-3.5 text-green-600" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Missing skills</div>
          <ul className="space-y-1">
            {match.missing.length === 0 && <li className="text-sm text-muted-foreground">No gaps detected</li>}
            {match.missing.map((m) => (
              <li key={m} className="flex items-center gap-1.5 text-sm">
                <X className="size-3.5 text-amber-600" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {match.suggestions.length > 0 && (
        <div className="rounded-lg bg-muted/60 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-medium">
            <Lightbulb className="size-3.5 text-amber-500" aria-hidden /> Suggested improvement
          </div>
          <ul className="list-inside list-disc text-sm text-muted-foreground">
            {match.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {!compact && (
        <div className="space-y-2">
          {match.breakdown.map((b) => (
            <div key={b.label}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-muted-foreground">
                  {b.label} <span className="opacity-60">· weight {Math.round(b.weight * 100)}%</span>
                </span>
                <span className="font-medium tabular-nums">{b.score}%</span>
              </div>
              <Progress value={b.score} className="h-1.5" />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
