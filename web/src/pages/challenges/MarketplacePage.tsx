import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, SearchX, Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import { useMe } from '@/api/session'
import {
  cardView,
  companyView,
  EMPTY_MARKETPLACE_FILTERS,
  useAllTechnologies,
  useChallenges,
  useMatches,
  useSavedIds,
  useToggleSaved,
  type ApiMatch,
  type CompensationFilter,
  type MarketplaceFilters,
  type ServerSort,
} from '@/api/challenges'
import { SourceTag } from '@/components/shared/MatchScore'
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
import { ChallengeCard, type CardMatch } from '@/components/shared/ChallengeCard'
import { EmptyState, PageHeader } from '@/components/shared/Blocks'

type SortKey = ServerSort | 'match'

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

function toCardMatch(m: ApiMatch): CardMatch {
  return { score: m.score, source: m.ai_label === 'AI' ? 'ai' : 'rules', reasons: m.reasons, missing: m.missing_skills, eligible: m.eligible }
}

export default function MarketplacePage() {
  const me = useMe().data ?? null
  const isEngineer = !!me?.roles.includes('engineer')
  const [filters, setFilters] = useState<MarketplaceFilters>(EMPTY_MARKETPLACE_FILTERS)
  const [sort, setSort] = useState<SortKey>(isEngineer ? 'match' : 'newest')
  const set = (patch: Partial<MarketplaceFilters>) => setFilters((f) => ({ ...f, ...patch }))

  const list = useChallenges(filters, sort === 'match' ? 'newest' : sort)
  const techs = useAllTechnologies()
  const savedIds = useSavedIds(!!me)
  const saved = useMemo(() => new Set(savedIds.data ?? []), [savedIds.data])
  const toggleSaved = useToggleSaved()
  const matchQuery = useMatches(isEngineer)
  const matchResult = matchQuery.data
  const matches = useMemo(() => new Map((matchResult?.status === 'ok' ? matchResult.items : []).map((m) => [m.challenge_id, m])), [matchResult])
  const matchSource = matchResult?.status === 'ok' ? matchResult.items[0] : undefined

  const results = useMemo(() => {
    const rows = list.data ?? []
    if (sort !== 'match' || !isEngineer) return rows
    return [...rows].sort((a, b) => (matches.get(b.id)?.score ?? -1) - (matches.get(a.id)?.score ?? -1))
  }, [list.data, sort, isEngineer, matches])

  const activeCount =
    filters.technologies.length + filters.difficulties.length + filters.categories.length + (filters.compensation !== 'any' ? 1 : 0) + (filters.hiringOnly ? 1 : 0) + (filters.savedOnly ? 1 : 0)

  const onToggleSave = (id: number) => {
    const next = !saved.has(id)
    toggleSaved.mutate(
      { id, saved: next },
      {
        onSuccess: () => toast(next ? 'Challenge saved' : 'Removed from saved'),
        onError: (e) => toast.error('Could not update saved challenges', { description: e.message }),
      },
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Marketplace"
        title="Technical challenges"
        description="Scoped engineering problems from companies. Every challenge shows compensation, an effort cap and whether it can lead to a hire."
      />

      <div className="sticky top-14 z-20 -mx-4 mb-5 space-y-3 border-b bg-background/90 px-4 pb-4 pt-1 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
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
                {isEngineer && <SelectItem value="match">Best match</SelectItem>}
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
          {me && (
            <div className="flex items-center gap-2">
              <Switch id="saved-only" checked={filters.savedOnly} onCheckedChange={(v) => set({ savedOnly: v })} />
              <Label htmlFor="saved-only" className="text-xs font-normal">Saved ({saved.size})</Label>
            </div>
          )}
          {(activeCount > 0 || filters.q) && (
            <Button variant="ghost" size="xs" onClick={() => setFilters(EMPTY_MARKETPLACE_FILTERS)} className="ml-auto">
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

      {matchResult?.status === 'needs-hours' && (
        <div className="mb-3 flex items-center gap-2 border-l-[3px] border-warning pl-3 text-sm" role="status">
          <AlertCircle className="size-4 text-warning" aria-hidden />
          Add the hours you can give each week to see match scores.
          <Link to="/engineer/profile" className="font-medium underline underline-offset-2">Update profile</Link>
        </div>
      )}
      {matchQuery.isError && <p className="mb-3 text-sm text-warning">Match scores are unavailable right now.</p>}

      <div className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        {list.isPending ? 'Loading challenges…' : `${results.length} challenge${results.length === 1 ? '' : 's'}`}
        {isEngineer && sort === 'match' && matchResult?.status === 'ok' && ' · ranked by match score'}
        {matchSource && (
          <span className="ml-2 inline-flex items-center gap-1.5">
            <SourceTag source={matchSource.ai_label === 'AI' ? 'ai' : 'rules'} demo={matchSource.synthetic_demo} />
            <span className="text-xs">{matchSource.note}</span>
          </span>
        )}
      </div>

      {list.isError ? (
        <EmptyState icon={AlertCircle} title="Challenges could not be loaded" description={list.error.message} action={<Button variant="outline" onClick={() => void list.refetch()}>Try again</Button>} />
      ) : !list.isPending && results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No challenges match these filters"
          description="Try removing a technology or widening the compensation range."
          action={<Button variant="outline" onClick={() => setFilters(EMPTY_MARKETPLACE_FILTERS)}>Reset filters</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {results.map((c, i) => (
              <ChallengeCard
                key={c.id}
                challenge={cardView(c)}
                company={companyView(c.company)}
                applicants={c.applicants}
                match={isEngineer ? (matchQuery.isPending ? 'pending' : matches.has(c.id) ? toCardMatch(matches.get(c.id)!) : undefined) : undefined}
                saved={saved.has(c.id)}
                onToggleSave={me ? () => onToggleSave(c.id) : undefined}
                index={i}
              />
            ))}
        </div>
      )}
    </div>
  )
}
