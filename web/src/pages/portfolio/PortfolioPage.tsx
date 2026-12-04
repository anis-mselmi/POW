import { Link, useParams } from 'react-router-dom'
import { Award, Loader2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePortfolio } from '@/api/profile'
import { useMe } from '@/api/session'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, PrototypeNotice, SectionTitle, TechTags } from '@/components/shared/Blocks'

/** Verified facts only: accepted contributions, issued certificates and quiz-measured skill levels. */
export default function PortfolioPage() {
  const id = Number(useParams().engineerId)
  const me = useMe()
  const query = usePortfolio(me.data ? id : 0)
  const p = query.data

  if (me.isPending || (me.data && query.isPending)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading portfolio">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!me.data) return <EmptyState title="Sign in to view portfolios" description="Portfolios are visible to signed-in POW members." action={<Button asChild><Link to={`/login?next=/portfolio/${id}`}>Sign in</Link></Button>} />
  if (!p) return <EmptyState title="Portfolio not found" action={<Button asChild><Link to="/">Home</Link></Button>} />

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Portfolio link copied')
    } catch {
      toast.info(window.location.href)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card className="gap-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <UserAvatar name={p.name} size="xl" />
          <div className="flex-1">
            <h1 className="text-2xl font-semibold">{p.name}</h1>
            <p className="text-muted-foreground">{p.headline}</p>
            {p.specialization && <p className="text-sm text-muted-foreground">{p.specialization}</p>}
          </div>
          <Button variant="outline" onClick={share}>
            <Share2 /> Share
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t pt-4 text-center">
          <div>
            <div className="text-xl font-semibold">{p.accepted_contributions}</div>
            <div className="text-xs text-muted-foreground">Accepted contributions</div>
          </div>
          <div>
            <div className="text-xl font-semibold">{p.certificates.length}</div>
            <div className="text-xs text-muted-foreground">Certificates</div>
          </div>
        </div>
        {p.synthetic && <PrototypeNotice>Demo account from seeded data. It does not describe a real person.</PrototypeNotice>}
      </Card>

      <section>
        <SectionTitle title="Certificates" />
        {p.certificates.length === 0 ? (
          <EmptyState icon={Award} title="No certificates yet" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {p.certificates.map((c) => (
              <Card key={c.public_id} className="gap-3 p-5">
                <div className="font-semibold">{c.challenge_title}</div>
                <div className="text-xs text-muted-foreground">
                  {c.company_name} · {formatDate(c.issued_at)} · {c.overall_score}%
                </div>
                <TechTags items={c.technologies} />
                <div className="font-mono text-xs text-muted-foreground">{c.public_id}</div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle title="Skill levels · measured by quiz" />
        {p.skills.length === 0 ? (
          <EmptyState title="No measured skills yet" />
        ) : (
          <Card className="gap-3 p-5">
            {p.skills.map((s) => (
              <div key={s.skill} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{s.skill}</span>
                  <span className="text-xs text-muted-foreground">{Math.round(s.level * 100)}%</span>
                </div>
                <Progress value={Math.round(s.level * 100)} className="h-1.5" />
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  )
}
