import { Bookmark, BookmarkCheck, Briefcase, CalendarClock, Clock, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import type { Challenge, Company, VerificationStatus } from '@/types'
import { daysUntil, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CompanyAvatar, LiveVerificationBadge, VerificationBadge } from './Avatars'
import { CategoryBadge, DifficultyBadge } from './Pill'
import { TechTags } from './Blocks'
import { MatchPending, MatchReasons, MatchRing, SourceTag } from './MatchScore'

export type CardChallenge = Pick<
  Challenge,
  'title' | 'summary' | 'category' | 'difficulty' | 'recruitmentOpportunity' | 'technologies' | 'estimatedHours' | 'maxEffortHours' | 'compensation' | 'deadline'
> & { id: string | number }

/** Company shown on a card. `synthetic: false` marks a real company, which gets the real verification badge. */
export type CardCompany = Pick<Company, 'name' | 'initials' | 'color'> & { verification: VerificationStatus; synthetic?: boolean }

export interface CardMatch {
  score: number
  source: 'ai' | 'rules'
  model?: string
  reasons?: string[]
  missing?: string[]
  eligible?: boolean
}

function CompanyBadge({ company }: { company: CardCompany }) {
  if (company.synthetic === false) return company.verification === 'verified' ? <LiveVerificationBadge status="VERIFIED" /> : null
  return <VerificationBadge status={company.verification} />
}

interface Props {
  challenge: CardChallenge
  company?: CardCompany
  applicants: number
  match?: CardMatch | 'pending'
  saved?: boolean
  onToggleSave?: () => void
  index?: number
  href?: string
}

export function ChallengeCard({ challenge, company, applicants, match, saved, onToggleSave, index = 0, href }: Props) {
  const days = daysUntil(challenge.deadline)
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.03 }}>
      <Card className="group relative h-full gap-0 p-5 transition-all hover:border-foreground/50 hover:hard-shadow">
        <div className="flex items-start gap-3">
          <CompanyAvatar company={company} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate">{company?.name}</span>
              {company && <CompanyBadge company={company} />}
            </div>
            <Link to={href ?? `/challenges/${challenge.id}`} className="mt-0.5 block font-[family-name:var(--font-display)] text-[17px] font-bold leading-snug tracking-tight after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {challenge.title}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            {match === 'pending' ? (
              <MatchPending />
            ) : (
              match && (
                <div className="relative z-10 flex flex-col items-center gap-1">
                  <MatchRing score={match.score} size={42} />
                  <SourceTag source={match.source} model={match.model} />
                </div>
              )
            )}
            {onToggleSave && (
              <Button variant="ghost" size="icon-sm" className="relative z-10 text-muted-foreground" onClick={onToggleSave} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save challenge'}>
                {saved ? <BookmarkCheck className="fill-marker text-foreground" /> : <Bookmark />}
              </Button>
            )}
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{challenge.summary}</p>
        {match && match !== 'pending' && match.reasons && (
          <div className="mt-3">
            <MatchReasons reasons={match.reasons} missing={match.missing ?? []} eligible={match.eligible} />
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <CategoryBadge category={challenge.category} />
          <DifficultyBadge difficulty={challenge.difficulty} />
          {challenge.recruitmentOpportunity && (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-teal/10 px-1.5 py-[3px] text-[11.5px] font-medium leading-none text-teal ring-1 ring-inset ring-teal/30">
              <Briefcase className="size-3" aria-hidden /> Hiring opportunity
            </span>
          )}
        </div>
        <TechTags items={challenge.technologies} max={4} className="mt-3" />
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden /> ~{challenge.estimatedHours}h · max {challenge.maxEffortHours}h
          </span>
          <span className="flex items-center gap-1.5 font-mono font-semibold text-foreground">{formatMoney(challenge.compensation)}</span>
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
