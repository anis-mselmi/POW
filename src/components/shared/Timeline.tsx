import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/format'
import type { StatusEvent } from '@/types'

export function StatusTimeline<S extends string>({ events, labels }: { events: StatusEvent<S>[]; labels: Record<S, string> }) {
  return (
    <ol className="relative space-y-4 border-l pl-5">
      {events.map((e, i) => {
        const last = i === events.length - 1
        return (
          <li key={`${e.status}-${e.at}-${i}`} className="relative">
            <span
              className={cn(
                'absolute -left-[26px] top-1 grid size-3 place-items-center rounded-full ring-4 ring-background',
                last ? 'bg-primary' : 'bg-muted-foreground/40',
              )}
              aria-hidden
            />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className={cn('text-sm font-medium', !last && 'text-muted-foreground')}>{labels[e.status]}</span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(e.at)} · {e.by}
              </span>
            </div>
            {e.note && <p className="mt-0.5 text-sm text-muted-foreground">{e.note}</p>}
          </li>
        )
      })}
    </ol>
  )
}

export function StepProgress<S extends string>({ steps, current, labels }: { steps: S[]; current: S; labels: Record<S, string> }) {
  const idx = steps.indexOf(current)
  return (
    <ol className="flex w-full items-center gap-1" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 flex-col gap-1.5">
          <div className={cn('h-1.5 rounded-full', i <= idx ? 'bg-primary' : 'bg-muted')} />
          <span className={cn('hidden text-[11px] sm:block', i === idx ? 'font-medium text-foreground' : 'text-muted-foreground')}>{labels[s]}</span>
        </li>
      ))}
    </ol>
  )
}
