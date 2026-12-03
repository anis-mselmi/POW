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
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight sm:text-[2rem]">{title}</h1>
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
  const bar = { blue: 'bg-primary', teal: 'bg-teal', violet: 'bg-foreground', amber: 'bg-warning', green: 'bg-teal', rose: 'bg-destructive' }[tone]
  const body = (
    <Card className={cn('group relative h-full gap-0 overflow-hidden p-4 transition-colors', to && 'hover:border-foreground/40')}>
      <span className={cn('absolute inset-x-0 top-0 h-[3px] origin-left scale-x-[0.18] transition-transform duration-300 group-hover:scale-x-100', bar)} aria-hidden />
      <div className="flex items-center gap-1.5">
        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="eyebrow">{label}</span>
      </div>
      <div className="mt-3 font-[family-name:var(--font-display)] text-[2rem] font-bold leading-none tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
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
    <div className={cn('flex flex-col items-center justify-center rounded-lg border border-dashed border-foreground/20 px-6 py-10 text-center', className)}>
      <Icon className="size-5 text-muted-foreground" aria-hidden />
      <h3 className="mt-3 font-[family-name:var(--font-sans)] text-sm font-semibold tracking-normal">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function PrototypeNotice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start gap-2.5 border-l-[3px] border-marker bg-marker/10 py-2 pl-3 pr-3 text-xs leading-relaxed text-foreground/80', className)}>
      <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-foreground/60" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export function SectionTitle({ title, action, className }: { title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="font-[family-name:var(--font-sans)] text-[13px] font-semibold uppercase tracking-[0.08em]">{title}</h2>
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
        <span key={t} className="rounded-[3px] border border-foreground/15 bg-background/60 px-1.5 py-0.5 font-mono text-[11px] text-foreground/75">
          {t}
        </span>
      ))}
      {max && items.length > max && <span className="px-1 text-[11px] text-muted-foreground">+{items.length - max}</span>}
    </div>
  )
}
