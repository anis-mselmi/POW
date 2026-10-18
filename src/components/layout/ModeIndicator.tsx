import { Link } from 'react-router-dom'
import { isLive } from '@/services/api'
import { useLiveSession } from '@/services/live-session'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function ModeIndicator({ className }: { className?: string }) {
  const health = useLiveSession((s) => s.health)
  const error = useLiveSession((s) => s.healthError)
  const user = useLiveSession((s) => s.user)

  if (!isLive) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className={cn('inline-flex items-center gap-1.5 rounded-[3px] border border-dashed border-foreground/30 px-2 py-1 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground', className)}>
            <span className="size-1.5 rounded-full bg-foreground/40" /> Demo mode
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">Everything runs in this browser with fictional data. No backend, no real integrations, rule-based matching. Set VITE_APP_MODE=live to use the API.</TooltipContent>
      </Tooltip>
    )
  }
  const ok = Boolean(health?.ok)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link to="/account" className={cn('inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-1 font-mono text-[10.5px] uppercase tracking-wider', ok ? 'border-teal/40 text-teal' : 'border-destructive/50 text-destructive', className)}>
          <span className={cn('size-1.5 rounded-full', ok ? 'bg-teal' : 'bg-destructive')} />
          {ok ? `Live${health?.ai.embeddings ? ' · AI' : ''}${user ? ` · ${user.email.split('@')[0]}` : ''}` : 'Live · API down'}
        </Link>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {ok
          ? `API connected (${health?.database}). AI matching: ${health?.ai.embeddingModel ?? 'not configured'}. ${user ? `Signed in to a real account as ${user.email}.` : 'Not signed in to a live account.'}`
          : `Live mode is configured but the API is unreachable (${error ?? 'unknown'}). Live features are unavailable — nothing is faked.`}
      </TooltipContent>
    </Tooltip>
  )
}
