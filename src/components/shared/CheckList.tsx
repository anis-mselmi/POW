import { cn } from '@/lib/utils'
import type { VerificationCheck } from '@/services/verification'

export function CheckList({ checks }: { checks: VerificationCheck[] }) {
  const tone = { pass: 'bg-teal', warn: 'bg-warning', fail: 'bg-destructive', 'not-performed': 'bg-foreground/25' }
  return (
    <ul className="divide-y divide-foreground/10 border-y border-foreground/15">
      {checks.map((c) => (
        <li key={c.key} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[14px_200px_1fr] sm:items-baseline">
          <span className={cn('size-2.5 translate-y-[1px] rounded-[1px]', tone[c.status])} aria-hidden />
          <span className="font-medium">
            {c.label} <span className="font-mono text-[10.5px] uppercase text-muted-foreground">{c.status}</span>
          </span>
          <span className="text-muted-foreground">{c.detail}</span>
        </li>
      ))}
    </ul>
  )
}
