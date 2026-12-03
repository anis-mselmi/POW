import { useMemo, useState } from 'react'
import { SearchX, Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount, useCompanyMap, useCurrentEngineer, useCurrentUser } from '@/hooks/use-session'
import { demonstratedSkills, useMatches } from '@/services/matching'
import { SourceTag } from '@/components/shared/MatchScore'
import { allTechnologies, EMPTY_FILTERS, filterChallenges, sortChallenges, type ChallengeFilters, type CompensationFilter, type SortKey } from '@/lib/filters'
import { CATEGORY_LABEL, DIFFICULTY_LABEL } from '@/lib/format'
import type { ChallengeCategory, Difficulty } from '@/types'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { EmptyState, PageHeader } from '@/components/shared/Blocks'

const DIFFS: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'expert']
const CATS: ChallengeCategory[] = ['hiring', 'paid', 'open-source']
const COMP: { value: CompensationFilter; label: string }[] = [
  { value: 'any', label: 'Any compensation' },
  { value: 'paid', label: 'Paid contributions' },
  { value: 'gte300', label: '€300 or more' },
  { value: 'gte500', label: '€500 or more' },
  { value: 'bounty', label: 'Bounties only' },
]

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

export default function MarketplacePage() {
  const challenges = useAppStore((s) => s.challenges)
  const savedMap = useAppStore((s) => s.saved)
  const toggleSaved = useAppStore((s) => s.toggleSaved)
  const user = useCurrentUser()
  const engineer = useCurrentEngineer()
  const companies = useCompanyMap()
  const applicants = useApplicantCount()
  const saved = useMemo(() => (user ? savedMap[user.id] ?? [] : []), [savedMap, user])

  const [filters, setFilters] = useState<ChallengeFilters>(EMPTY_FILTERS)
  const [sort, setSort] = useState<SortKey>(engineer ? 'match' : 'newest')
  const set = (patch: Partial<ChallengeFilters>) => setFilters((f) => ({ ...f, ...patch }))

  const techs = useMemo(() => allTechnologies(challenges), [challenges])
  const submissions = useAppStore((s) => s.submissions)
  const published = useMemo(() => challenges.filter((c) => c.status === 'published'), [challenges])
  const demonstrated = useMemo(() => (engineer ? demonstratedSkills(engineer.id, submissions, challenges) : []), [engineer, submissions, challenges])
  const { set: matchSet, loading: matchLoading } = useMatches(engineer, published, demonstrated)
  const matches = useMemo(() => matchSet?.matches ?? new Map(), [matchSet])

  const results = useMemo(() => {
    const filtered = filterChallenges(challenges, filters, { companies, saved })
    return sortChallenges(filtered, sort, { applicants, match: engineer ? (c) => matches.get(c.id)?.score ?? 0 : undefined })
  }, [challenges, filters, companies, saved, sort, applicants, matches, engineer])

  const activeCount =
    filters.technologies.length + filters.difficulties.length + filters.categories.length + (filters.compensation !== 'any' ? 1 : 0) + (filters.hiringOnly ? 1 : 0) + (filters.savedOnly ? 1 : 0)

  return (
    <div>
      <PageHeader
        eyebrow="Marketplace"
        title="Technical challenges"
        description="Scoped engineering problems from fictional demo companies. Every challenge shows compensation, an effort cap and whether it can lead to a hire."
      />

      <div className="sticky top-14 z-20 -mx-4 mb-5 space-y-3 border-b bg-background/90 px-4 pb-4 pt-1 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={filters.query}
              onChange={(e) => set({ query: e.target.value })}
              placeholder="Search by title, company or technology…"
              className="pl-9"
              aria-label="Search challenges"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <SlidersHorizontal /> Technologies
                  {filters.technologies.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{filters.technologies.length}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-2">
                <div className="max-h-72 overflow-y-auto">
                  {techs.map((t) => (
                    <label key={t} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent">
                      <Checkbox checked={filters.technologies.includes(t)} onCheckedChange={() => set({ technologies: toggle(filters.technologies, t) })} />
                      {t}
                    </label>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            <Select value={filters.compensation} onValueChange={(v) => set({ compensation: v as CompensationFilter })}>
              <SelectTrigger className="min-w-0 flex-1 sm:w-44 sm:flex-none" aria-label="Compensation filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMP.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger className="min-w-0 flex-1 sm:w-40 sm:flex-none" aria-label="Sort challenges">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {engineer && <SelectItem value="match">Best match</SelectItem>}
                <SelectItem value="newest">Newest</SelectItem>
                <SelectItem value="deadline">Deadline soonest</SelectItem>
                <SelectItem value="compensation">Highest pay</SelectItem>
                <SelectItem value="applicants">Most popular</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {CATS.map((c) => (
            <Chip key={c} active={filters.categories.includes(c)} onClick={() => set({ categories: toggle(filters.categories, c) })}>
              {CATEGORY_LABEL[c]}
            </Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          {DIFFS.map((d) => (
            <Chip key={d} active={filters.difficulties.includes(d)} onClick={() => set({ difficulties: toggle(filters.difficulties, d) })}>
              {DIFFICULTY_LABEL[d]}
            </Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <div className="flex items-center gap-2">
            <Switch id="hiring-only" checked={filters.hiringOnly} onCheckedChange={(v) => set({ hiringOnly: v })} />
            <Label htmlFor="hiring-only" className="text-xs font-normal">Hiring opportunities</Label>
          </div>
          {user && (
            <div className="flex items-center gap-2">
              <Switch id="saved-only" checked={filters.savedOnly} onCheckedChange={(v) => set({ savedOnly: v })} />
              <Label htmlFor="saved-only" className="text-xs font-normal">Saved ({saved.length})</Label>
            </div>
          )}
          {(activeCount > 0 || filters.query) && (
            <Button variant="ghost" size="xs" onClick={() => setFilters(EMPTY_FILTERS)} className="ml-auto">
              <X /> Clear filters
            </Button>
          )}
        </div>
        {filters.technologies.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {filters.technologies.map((t) => (
              <button key={t} onClick={() => set({ technologies: toggle(filters.technologies, t) })} className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs text-primary">
                {t} <X className="size-3" aria-label={`Remove ${t}`} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        {results.length} challenge{results.length === 1 ? '' : 's'}
        {engineer && sort === 'match' && (matchLoading ? ' · computing AI match scores…' : ' · ranked by match score')}
        {engineer && matchSet && (
          <span className="ml-2 inline-flex items-center gap-1.5">
            <SourceTag source={matchSet.source} model={matchSet.model} reason={matchSet.fallbackReason} />
            {matchSet.source === 'rules' && matchSet.fallbackReason && matchSet.fallbackReason !== 'Demo mode' && <span className="text-warning">AI unavailable — showing rule-based scores ({matchSet.fallbackReason})</span>}
          </span>
        )}
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No challenges match these filters"
          description="Try removing a technology or widening the compensation range."
          action={<Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>Reset filters</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {results.map((c, i) => (
              <ChallengeCard
                key={c.id}
                challenge={c}
                company={companies.get(c.companyId)}
                applicants={applicants(c)}
                match={engineer ? (matchLoading ? 'pending' : matches.get(c.id)) : undefined}
                saved={saved.includes(c.id)}
                onToggleSave={
                  user
                    ? () => {
                        const now = toggleSaved(c.id)
                        toast(now ? 'Challenge saved' : 'Removed from saved')
                      }
                    : undefined
                }
                index={i}
              />
            ))}
        </div>
      )}
    </div>
  )
}
