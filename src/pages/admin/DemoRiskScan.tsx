import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAppStore } from '@/store/app-store'
import { challengeIndicators, submissionIndicators } from '../../../shared/challenge-risk'
import { Card } from '@/components/ui/card'
import { EmptyState, SectionTitle } from '@/components/shared/Blocks'
import { Pill } from '@/components/shared/Pill'

const tone = (r: string) => (r === 'high' ? 'red' : r === 'medium' ? 'amber' : 'neutral') as 'red' | 'amber' | 'neutral'

export function DemoRiskScan() {
  const challenges = useAppStore((s) => s.challenges)
  const submissions = useAppStore((s) => s.submissions)
  const companies = useAppStore((s) => s.companies)
  const challengeHits = useMemo(
    () => challenges.filter((c) => c.status !== 'archived').flatMap((c) => challengeIndicators(c, challenges).map((i) => ({ ...i, challenge: c }))),
    [challenges],
  )
  const subHits = useMemo(() => submissionIndicators(submissions), [submissions])

  return (
    <div className="space-y-6">
      <p className="border-l-[3px] border-marker pl-3 text-sm text-muted-foreground">
        Same transparent rules the live server applies, run here over the demo dataset. Indicators are prompts for human review, not verdicts.
      </p>
      <section>
        <SectionTitle title={`Challenge indicators (${challengeHits.length})`} />
        <Card className="gap-0 p-0">
          {challengeHits.length === 0 && <EmptyState title="No challenge indicators" description="Try publishing an unpaid 20-hour challenge or one asking for a ‘registration fee’." className="m-4" />}
          {challengeHits.map((h, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b border-foreground/10 p-4 text-sm last:border-0">
              <Pill tone={tone(h.risk)}>{h.risk}</Pill>
              <span className="font-mono text-xs">{h.rule}</span>
              <Link to={`/challenges/${h.challenge.id}`} className="font-medium hover:underline">{h.challenge.title}</Link>
              <span className="text-muted-foreground">· {companies.find((c) => c.id === h.challenge.companyId)?.name}</span>
              <span className="w-full text-muted-foreground">{h.reason}</span>
            </div>
          ))}
        </Card>
      </section>
      <section>
        <SectionTitle title={`Submission indicators (${subHits.length})`} />
        <Card className="gap-0 p-0">
          {subHits.length === 0 && <EmptyState title="No duplicate or reused evidence in demo submissions" className="m-4" />}
          {subHits.map((h, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b border-foreground/10 p-4 text-sm last:border-0">
              <Pill tone={tone(h.risk)}>{h.risk}</Pill>
              <span className="font-mono text-xs">{h.rule}</span>
              <span className="w-full text-muted-foreground">{h.reason}</span>
              <span className="font-mono text-[11px] text-muted-foreground">submissions: {h.submissionIds.join(', ')}</span>
            </div>
          ))}
        </Card>
      </section>
    </div>
  )
}
