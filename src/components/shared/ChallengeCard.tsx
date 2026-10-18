import { Bookmark, BookmarkCheck, Briefcase, CalendarClock, Clock, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import type { Challenge, Company, MatchResult } from '@/types'
import { daysUntil, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, VerificationBadge } from './Avatars'
import { CategoryBadge, DifficultyBadge } from './Pill'
import { TechTags } from './Blocks'
import { MatchRing } from './MatchScore'

interface Props {
  challenge: Challenge
  company?: Company
  applicants: number
  match?: MatchResult
  saved?: boolean
  onToggleSave?: () => void
  index?: number
}

export function ChallengeCard({ challenge, company, applicants, match, saved, onToggleSave, index = 0 }: Props) {
  const days = daysUntil(challenge.deadline)
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.03 }}>
      <Card className="group relative h-full gap-0 p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
        <div className="flex items-start gap-3">
          <CompanyAvatar company={company} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate">{company?.name}</span>
              {company && <VerificationBadge status={company.verification} />}
            </div>
            <Link to={`/challenges/${challenge.id}`} className="mt-0.5 block font-semibold leading-snug after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {challenge.title}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            {match && <MatchRing score={match.score} size={42} />}
            {onToggleSave && (
              <Button variant="ghost" size="icon-sm" className="relative z-10 text-muted-foreground" onClick={onToggleSave} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save challenge'}>
                {saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
              </Button>
            )}
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{challenge.summary}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <CategoryBadge category={challenge.category} />
          <DifficultyBadge difficulty={challenge.difficulty} />
          {challenge.recruitmentOpportunity && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-2 py-0.5 text-xs font-medium text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:text-teal-300">
              <Briefcase className="size-3" aria-hidden /> Hiring opportunity
            </span>
          )}
        </div>
        <TechTags items={challenge.technologies} max={4} className="mt-3" />
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden /> ~{challenge.estimatedHours}h · max {challenge.maxEffortHours}h
          </span>
          <span className="flex items-center gap-1.5 font-medium text-foreground">{formatMoney(challenge.compensation)}</span>
          <span className={cn('flex items-center gap-1.5', days <= 7 && days > 0 && 'text-amber-600 dark:text-amber-400')}>
            <CalendarClock className="size-3.5" aria-hidden /> {days > 0 ? `${days} days left` : 'Closed'}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="size-3.5" aria-hidden /> {applicants} applicants
          </span>
        </div>
      </Card>
    </motion.div>
  )
}
