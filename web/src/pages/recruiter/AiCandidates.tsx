import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { EMPTY_MARKETPLACE_FILTERS, useChallenges } from '@/api/challenges'
import { useCandidates } from '@/api/recruitment'
import { Card } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UserAvatar } from '@/components/shared/Avatars'
import { SectionTitle } from '@/components/shared/Blocks'
import { MatchReasons, MatchRing, SourceTag } from '@/components/shared/MatchScore'

/** Applicants of one of the company's open challenges, ranked by the predictor. A ranking is a suggestion only. */
export function AiCandidates({ companyIds }: { companyIds: number[] }) {
  const all = useChallenges(EMPTY_MARKETPLACE_FILTERS, 'newest')
  const mine = (all.data ?? []).filter((c) => companyIds.includes(c.company.id))
  const [challengeId, setChallengeId] = useState<number>()
  const selected = challengeId ?? mine[0]?.id
  const ranking = useCandidates(selected)
  const rows = ranking.data ?? []

  if (mine.length === 0) return null
  return (
    <Card className="gap-4 p-5">
      <SectionTitle title="Applicants ranked for a challenge" className="mb-0" action={rows[0] && <SourceTag source={rows[0].ai_label === 'AI' ? 'ai' : 'rules'} demo={rows[0].synthetic_demo} />} />
      <Select value={String(selected)} onValueChange={(v) => setChallengeId(Number(v))}>
        <SelectTrigger className="w-full" aria-label="Challenge">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {mine.map((c) => (
            <SelectItem key={c.id} value={String(c.id)}>
              {c.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {ranking.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Ranking applicants" />
      ) : ranking.isError ? (
        <p className="text-sm text-muted-foreground">{ranking.error.message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No applicants with weekly hours on their profile yet.</p>
      ) : (
        <ol className="divide-y divide-foreground/10 border-y border-foreground/15">
          {rows.slice(0, 5).map((m, i) => (
            <li key={m.engineer_id} className="flex items-start gap-3 py-2.5">
              <span className="w-4 pt-1 font-mono text-xs text-muted-foreground">{i + 1}</span>
              <UserAvatar name={m.engineer_name} size="sm" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="truncate text-sm font-medium">{m.engineer_name}</div>
                <MatchReasons reasons={m.reasons} missing={m.missing_skills} eligible={m.eligible} />
              </div>
              <MatchRing score={m.score} size={36} />
            </li>
          ))}
        </ol>
      )}
      {rows[0] && rows[0].excluded_without_availability > 0 && (
        <p className="text-xs text-muted-foreground">{rows[0].excluded_without_availability} applicant(s) not ranked: no weekly hours on their profile.</p>
      )}
      <p className="text-[11px] text-muted-foreground">{rows[0]?.note ?? 'Relevance, not a hiring prediction.'} Review accepted contributions before shortlisting; you decide.</p>
    </Card>
  )
}
