import { BadgeCheck, Clock, FlaskConical, ShieldAlert, ShieldOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { initials } from '@/lib/format'
import type { Company, VerificationStatus } from '@/types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const SIZES = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg', xl: 'size-20 text-2xl' }
type Size = keyof typeof SIZES

export function CompanyAvatar({ company, size = 'md', className }: { company?: Pick<Company, 'initials' | 'color' | 'name'>; size?: Size; className?: string }) {
  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-[4px] font-[family-name:var(--font-display)] font-bold text-white', SIZES[size], className)}
      style={{ backgroundColor: company?.color ?? '#64748B' }}
      aria-label={company?.name}
      role="img"
    >
      {company?.initials ?? '?'}
    </div>
  )
}

export function UserAvatar({ name, color, size = 'md', className }: { name: string; color?: string; size?: Size; className?: string }) {
  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-full font-semibold text-white', SIZES[size], className)}
      style={{ backgroundColor: color ?? '#64748B' }}
      aria-label={name}
      role="img"
    >
      {initials(name)}
    </div>
  )
}

const DEMO_LABEL: Record<VerificationStatus, string> = {
  verified: 'Demo verified',
  pending: 'Demo · pending',
  unverified: 'Demo · unverified',
  suspended: 'Demo · suspended',
}

/**
 * Badge for companies in the local demo dataset. These are fictional, so the badge never uses the genuine
 * "verified" mark — only server-verified live companies get that (see LiveVerificationBadge).
 */
export function VerificationBadge({ status, showLabel = false, className }: { status: VerificationStatus; showLabel?: boolean; className?: string }) {
  const Icon = status === 'suspended' ? ShieldOff : status === 'pending' ? Clock : status === 'verified' ? FlaskConical : ShieldAlert
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-[3px] border border-dashed border-foreground/30 px-1 py-px font-mono text-[10px] uppercase leading-none tracking-wide text-muted-foreground',
            status === 'suspended' && 'border-destructive/50 text-destructive',
            className,
          )}
          tabIndex={0}
        >
          <Icon className="size-3" aria-hidden />
          {showLabel ? DEMO_LABEL[status] : 'demo'}
          {!showLabel && <span className="sr-only">{DEMO_LABEL[status]}</span>}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        Fictional demo company. This status is part of the demo dataset and is not a SkillBridge verification. Real companies are verified through the evidence-based process in live mode.
      </TooltipContent>
    </Tooltip>
  )
}

export function LiveVerificationBadge({ status, className }: { status: 'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | 'MORE_INFORMATION_REQUIRED'; className?: string }) {
  if (status === 'VERIFIED') {
    return (
      <span className={cn('inline-flex items-center gap-1 rounded-[3px] bg-teal px-1.5 py-[3px] text-[11px] font-semibold leading-none text-teal-foreground', className)}>
        <BadgeCheck className="size-3.5" aria-hidden /> Verified company
      </span>
    )
  }
  const label = { UNVERIFIED: 'Not verified', PENDING_REVIEW: 'Verification pending', REJECTED: 'Verification rejected', MORE_INFORMATION_REQUIRED: 'More information required' }[status]
  return <span className={cn('inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-[3px] text-[11px] font-medium leading-none text-muted-foreground', className)}>{label}</span>
}
