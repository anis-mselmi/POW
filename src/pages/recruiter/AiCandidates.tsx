import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { demonstratedSkills, useCandidateRanking } from '@/services/matching'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UserAvatar } from '@/components/shared/Avatars'
import { SectionTitle } from '@/components/shared/Blocks'
import { MatchPending, MatchRing, SourceTag } from '@/components/shared/MatchScore'

export function AiCandidates({ companyId }: { companyId: string }) {
  const challenges = useAppStore((s) => s.challenges)
  const engineers = useAppStore((s) => s.engineers)
  const submissions = useAppStore((s) => s.submissions)
  const recruitment = useAppStore((s) => s.recruitment)
  const addToPipeline = useAppStore((s) => s.addToPipeline)
  const mine = useMemo(() => challenges.filter((c) => c.companyId === companyId && c.status === 'published'), [challenges, companyId])
  const [challengeId, setChallengeId] = useState<string>()
  const challenge = mine.find((c) => c.id === (challengeId ?? mine[0]?.id))
  const ranking = useCandidateRanking(challenge, engineers, (id) => demonstratedSkills(id, submissions, challenges))
  const inPipeline = new Set(recruitment.filter((r) => r.companyId === companyId).map((r) => r.engineerId))

  if (!challenge) return null
  return (
    <Card className="gap-4 p-5">
      <SectionTitle
        title="Candidate recommendations"
        className="mb-0"
        action={ranking && <SourceTag source={ranking.source} reason={ranking.reason} />}
      />
      <Select value={challenge.id} onValueChange={setChallengeId}>
        <SelectTrigger className="w-full" aria-label="Challenge"><SelectValue /></SelectTrigger>
        <SelectContent>{mine.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
      </Select>
      {!ranking ? (
        <div className="flex items-center gap-3 text-sm text-muted-foreground"><MatchPending size={32} /> Ranking engineers…</div>
      ) : (
        <ol className="divide-y divide-foreground/10 border-y border-foreground/15">
          {ranking.list.slice(0, 5).map((m, i) => {
            const e = engineers.find((x) => x.id === m.subjectId)!
            return (
              <li key={m.subjectId} className="flex items-center gap-3 py-2.5">
                <span className="w-4 font-mono text-xs text-muted-foreground">{i + 1}</span>
                <UserAvatar name={e.fullName} color={e.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link to={`/portfolio/${e.id}`} className="block truncate text-sm font-medium hover:underline">{e.fullName}</Link>
                  <div className="truncate text-xs text-muted-foreground">{m.matched.slice(0, 4).join(', ') || 'no directly relevant skills'}</div>
                </div>
                <MatchRing score={m.score} size={36} />
                {inPipeline.has(e.id) ? (
                  <span className="w-20 text-right font-mono text-[10.5px] uppercase text-muted-foreground">in pipeline</span>
                ) : (
                  <Button size="xs" variant="outline" className="w-20" onClick={() => { const r = addToPipeline(e.id); if (r.ok) toast.success(`${e.fullName} shortlisted`); else toast.error(r.error) }}>
                    <UserPlus /> Shortlist
                  </Button>
                )}
              </li>
            )
          })}
        </ol>
      )}
      <p className="text-[11px] text-muted-foreground">Ranks skill relevance only. Self-declared skills are not proof — review accepted contributions before shortlisting. Scores never predict hiring outcomes.</p>
    </Card>
  )
}
