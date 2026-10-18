import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, BadgeCheck, Building2, CheckCircle2, Sparkles } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar } from '@/components/shared/Avatars'
import { MatchRing } from '@/components/shared/MatchScore'
import { CategoryBadge, DifficultyBadge, StageBadge } from '@/components/shared/Pill'
import { TechTags } from '@/components/shared/Blocks'
import { formatMoney } from '@/lib/format'

export function LandingHero() {
  const challenges = useAppStore((s) => s.challenges)
  const companies = useAppStore((s) => s.companies)
  const ch = challenges.find((c) => c.id === 'ch-react-auth') ?? challenges[0]
  const company = companies.find((c) => c.id === ch?.companyId)

  return (
    <section className="relative overflow-hidden border-b">
      <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.1fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground shadow-xs">
            <span className="size-1.5 rounded-full bg-teal" aria-hidden /> Prove Your Skills. Solve Real Problems. Get Hired.
          </span>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Your Skills Deserve <br className="hidden sm:block" />
            More Than a <span className="text-primary">CV.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            Prove your engineering abilities by solving real technical challenges from verified companies. Earn credible recognition and unlock genuine career opportunities.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/challenges">
                Explore Challenges <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/company/challenges/new">
                <Building2 /> Post a Challenge
              </Link>
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {['Paid, effort-capped challenges', 'Company-reviewed contributions', 'Shareable certificates'].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-teal" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </motion.div>

        {ch && (
          <motion.div className="relative mx-auto w-full max-w-md" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
            <Card className="gap-0 p-5 shadow-xl">
              <div className="flex items-start gap-3">
                <CompanyAvatar company={company} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    {company?.name} <BadgeCheck className="size-3.5 text-primary" aria-hidden />
                  </div>
                  <div className="font-semibold">{ch.title}</div>
                </div>
                <MatchRing score={87} />
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{ch.summary}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <CategoryBadge category={ch.category} />
                <DifficultyBadge difficulty={ch.difficulty} />
              </div>
              <TechTags items={ch.technologies} className="mt-3" />
              <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
                <span className="text-muted-foreground">~{ch.estimatedHours}h · capped at {ch.maxEffortHours}h</span>
                <span className="font-semibold">{formatMoney(ch.compensation)}</span>
              </div>
            </Card>
            <motion.div
              className="absolute -left-6 -bottom-10 hidden w-56 sm:block"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.35 }}
            >
              <Card className="gap-2 p-3 shadow-lg">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="size-3.5 text-teal" aria-hidden /> Why you match
                </div>
                <div className="flex flex-wrap gap-1">
                  {['React', 'TypeScript', 'Git'].map((s) => (
                    <span key={s} className="rounded bg-green-500/10 px-1.5 py-0.5 text-[11px] text-green-700 dark:text-green-300">
                      ✓ {s}
                    </span>
                  ))}
                  <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">+ Unit testing</span>
                </div>
              </Card>
            </motion.div>
            <motion.div className="absolute -right-4 -top-6 hidden sm:block" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
              <Card className="flex-row items-center gap-2 px-3 py-2 shadow-lg">
                <StageBadge stage="interview" />
                <span className="text-xs text-muted-foreground">Invitation accepted</span>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </div>
    </section>
  )
}
