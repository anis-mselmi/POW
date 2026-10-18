import type { LucideIcon } from 'lucide-react'
import { FlaskConical, Inbox } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.65rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function KpiCard({
  label,
  value,
  icon: Icon,
  hint,
  to,
  tone = 'blue',
  index = 0,
}: {
  label: string
  value: ReactNode
  icon: LucideIcon
  hint?: ReactNode
  to?: string
  tone?: 'blue' | 'teal' | 'violet' | 'amber' | 'green' | 'rose'
  index?: number
}) {
  const toneCls = {
    blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    teal: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
    violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    green: 'bg-green-500/10 text-green-600 dark:text-green-400',
    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  }[tone]
  const body = (
    <Card className={cn('h-full gap-0 p-4 transition-colors', to && 'hover:border-primary/40 hover:bg-accent/40')}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className={cn('grid size-8 place-items-center rounded-md', toneCls)}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  )
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04, duration: 0.25 }}>
      {to?.startsWith('#') ? (
        <a href={to} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
          {body}
        </a>
      ) : to ? (
        <Link to={to} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
          {body}
        </Link>
      ) : (
        body
      )}
    </motion.div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }: { icon?: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center', className)}>
      <div className="grid size-11 place-items-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
      </div>
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function PrototypeNotice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start gap-2.5 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200', className)}>
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export function SectionTitle({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {action}
    </div>
  )
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value}</dd>
    </div>
  )
}

export function TechTags({ items, max, className }: { items: string[]; max?: number; className?: string }) {
  const shown = max ? items.slice(0, max) : items
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {shown.map((t) => (
        <span key={t} className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
          {t}
        </span>
      ))}
      {max && items.length > max && <span className="px-1 text-[11px] text-muted-foreground">+{items.length - max}</span>}
    </div>
  )
}
