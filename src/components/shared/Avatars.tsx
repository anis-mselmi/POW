import { BadgeCheck, Clock, ShieldAlert, ShieldOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { initials } from '@/lib/format'
import type { Company, VerificationStatus } from '@/types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const SIZES = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg', xl: 'size-20 text-2xl' }
type Size = keyof typeof SIZES

export function CompanyAvatar({ company, size = 'md', className }: { company?: Pick<Company, 'initials' | 'color' | 'name'>; size?: Size; className?: string }) {
  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-lg font-semibold text-white shadow-sm', SIZES[size], className)}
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

const VERIFY: Record<VerificationStatus, { label: string; icon: typeof BadgeCheck; cls: string; tip: string }> = {
  verified: { label: 'Verified', icon: BadgeCheck, cls: 'text-primary', tip: 'Demo verification badge — set by a platform admin in this prototype, not an independent identity check.' },
  pending: { label: 'Verification pending', icon: Clock, cls: 'text-amber-600 dark:text-amber-400', tip: 'Company documents are awaiting admin review (simulated).' },
  unverified: { label: 'Unverified', icon: ShieldAlert, cls: 'text-muted-foreground', tip: 'This company has not been verified in the demo.' },
  suspended: { label: 'Suspended', icon: ShieldOff, cls: 'text-red-600', tip: 'Suspended by platform moderation (simulated).' },
}

export function VerificationBadge({ status, showLabel = false, className }: { status: VerificationStatus; showLabel?: boolean; className?: string }) {
  const v = VERIFY[status]
  const Icon = v.icon
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('inline-flex items-center gap-1 text-xs font-medium', v.cls, className)} tabIndex={0}>
          <Icon className="size-4" aria-hidden />
          {showLabel ? v.label : <span className="sr-only">{v.label}</span>}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{v.tip}</TooltipContent>
    </Tooltip>
  )
}
