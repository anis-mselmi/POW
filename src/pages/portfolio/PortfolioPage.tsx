import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { Award, Briefcase, ExternalLink, GitPullRequest, GraduationCap, MapPin, Quote, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap, useCurrentUser } from '@/hooks/use-session'
import { AVAILABILITY_LABEL, formatDate, rubricAverage } from '@/lib/format'
import type { Proficiency } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CompanyAvatar, UserAvatar } from '@/components/shared/Avatars'
import { EmptyState, PrototypeNotice, SectionTitle, TechTags } from '@/components/shared/Blocks'
import { FigmaIcon, GithubIcon, GitlabIcon, LinkedinIcon } from '@/components/brand/BrandIcons'

const LEVEL_W: Record<Proficiency, string> = { beginner: 'w-1/4', intermediate: 'w-2/4', advanced: 'w-3/4', expert: 'w-full' }

export default function PortfolioPage() {
  const { engineerId } = useParams()
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === engineerId))
  const submissions = useAppStore((s) => s.submissions)
  const evaluations = useAppStore((s) => s.evaluations)
  const certificates = useAppStore((s) => s.certificates)
  const user = useCurrentUser()
  const companies = useCompanyMap()
  const chMap = useChallengeMap()

  const accepted = useMemo(
    () =>
      submissions
        .filter((s) => s.engineerId === engineerId && s.status === 'accepted')
        .map((s) => ({ sub: s, evaluation: [...evaluations].reverse().find((e) => e.submissionId === s.id && e.decision === 'accepted'), cert: certificates.find((c) => c.submissionId === s.id) })),
    [submissions, evaluations, certificates, engineerId],
  )
  const certs = useMemo(() => certificates.filter((c) => c.engineerId === engineerId), [certificates, engineerId])

  if (!engineer) return <EmptyState title="Portfolio not found" action={<Button asChild><Link to="/">Home</Link></Button>} />

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Portfolio link copied')
    } catch {
      toast.info(window.location.href)
    }
  }
  const links = [
    { url: engineer.links.github, icon: GithubIcon, label: 'GitHub' },
    { url: engineer.links.gitlab, icon: GitlabIcon, label: 'GitLab' },
    { url: engineer.links.figma, icon: FigmaIcon, label: 'Figma' },
    { url: engineer.links.linkedin, icon: LinkedinIcon, label: 'LinkedIn' },
    { url: engineer.links.portfolio, icon: ExternalLink, label: 'Website' },
  ].filter((l) => l.url)
  const sorted = [...engineer.skills].sort((a, b) => ['expert', 'advanced', 'intermediate', 'beginner'].indexOf(a.level) - ['expert', 'advanced', 'intermediate', 'beginner'].indexOf(b.level))

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="gap-0 overflow-hidden p-0">
          <div className="relative flex h-28 items-end justify-end bg-foreground px-6 pb-3">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-background/60">Portfolio · verified contributions</span>
          </div>
          <div className="flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end">
            <UserAvatar name={engineer.fullName} color={engineer.avatarColor} size="xl" className="-mt-10 ring-4 ring-card" />
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold tracking-tight">{engineer.fullName}</h1>
              <p className="text-muted-foreground">{engineer.headline}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {engineer.location && <span className="flex items-center gap-1"><MapPin className="size-4" /> {engineer.location}</span>}
                {engineer.university && <span className="flex items-center gap-1"><GraduationCap className="size-4" /> {engineer.university}</span>}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={share}><Share2 /> Share</Button>
              {user?.engineerId === engineer.id && <Button asChild><Link to="/engineer/profile">Edit</Link></Button>}
            </div>
          </div>
        </Card>
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {engineer.bio && (
            <Card className="gap-2 p-5">
              <SectionTitle title="About" className="mb-0" />
              <p className="text-sm leading-relaxed text-muted-foreground">{engineer.bio}</p>
            </Card>
          )}
          <section>
            <SectionTitle title={`Accepted contributions (${accepted.length})`} />
            {accepted.length === 0 ? (
              <EmptyState icon={GitPullRequest} title="No accepted contributions yet" />
            ) : (
              <div className="space-y-4">
                {accepted.map(({ sub, evaluation, cert }) => {
                  const ch = chMap.get(sub.challengeId)
                  const company = companies.get(ch?.companyId ?? '')
                  return (
                    <Card key={sub.id} className="gap-3 p-5">
                      <div className="flex items-start gap-3">
                        <CompanyAvatar company={company} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold">{ch?.title}</div>
                          <div className="text-xs text-muted-foreground">{company?.name} · accepted {formatDate(sub.updatedAt)}{evaluation && ` · ${rubricAverage(evaluation.scores)}% evaluation`}</div>
                        </div>
                      </div>
                      <p className="line-clamp-3 text-sm text-muted-foreground">{sub.explanation}</p>
                      {ch && <TechTags items={ch.technologies} />}
                      {evaluation && (
                        <blockquote className="flex gap-2 rounded-lg bg-muted/50 p-3 text-sm">
                          <Quote className="size-4 shrink-0 text-muted-foreground" />
                          <span><span className="italic">“{evaluation.feedback}”</span> <span className="text-xs text-muted-foreground">— {evaluation.reviewerName}, {company?.name}</span></span>
                        </blockquote>
                      )}
                      <div className="flex flex-wrap gap-3 text-sm">
                        {sub.prUrl && <a href={sub.prUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline"><GitPullRequest className="size-4" /> Pull request</a>}
                        {sub.figmaUrl && <a href={sub.figmaUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline"><FigmaIcon className="size-4" /> Design file</a>}
                        {cert && <Link to={`/verify/${cert.id}`} className="flex items-center gap-1 text-primary hover:underline"><Award className="size-4" /> Certificate {cert.id}</Link>}
                      </div>
                    </Card>
                  )
                })}
              </div>
            )}
          </section>
          <section>
            <SectionTitle title="Certificates" />
            {certs.length === 0 ? (
              <EmptyState icon={Award} title="No certificates yet" />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {certs.map((c) => (
                  <Link key={c.id} to={`/verify/${c.id}`}>
                    <Card className="gap-1 p-4 hover:border-primary/40">
                      <div className="flex items-center gap-2 text-sm font-medium"><Award className="size-4 text-teal" /> {c.challengeTitle}</div>
                      <div className="text-xs text-muted-foreground">{companies.get(c.companyId)?.name} · {formatDate(c.issuedAt)} · <span className="font-mono">{c.id}</span></div>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
        <aside className="space-y-6">
          <Card className="gap-3 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold"><Briefcase className="size-4 text-teal" /> Recruitment availability</div>
            <div className="rounded-md bg-teal-500/10 px-3 py-2 text-sm font-medium text-teal-700 dark:text-teal-300">{AVAILABILITY_LABEL[engineer.availability]}</div>
            <div>
              <div className="mb-1.5 text-xs text-muted-foreground">Career interests</div>
              <div className="flex flex-wrap gap-1.5">{engineer.interests.map((i) => <span key={i} className="rounded-full border px-2 py-0.5 text-xs">{i}</span>)}</div>
            </div>
          </Card>
          <Card className="gap-3 p-5">
            <SectionTitle title="Technical skills" className="mb-0" />
            <ul className="space-y-2.5">
              {sorted.map((s) => (
                <li key={s.name}>
                  <div className="mb-1 flex justify-between text-sm"><span>{s.name}</span><span className="text-xs capitalize text-muted-foreground">{s.level}</span></div>
                  <div className="h-1.5 rounded-full bg-muted"><div className={`h-1.5 rounded-full bg-primary ${LEVEL_W[s.level]}`} /></div>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted-foreground">Self-reported levels. Accepted contributions are the verified signal.</p>
          </Card>
          {links.length > 0 && (
            <Card className="gap-2 p-5">
              <SectionTitle title="Links" className="mb-0" />
              {links.map((l) => (
                <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                  <l.icon className="size-4" /> {l.label} <ExternalLink className="ml-auto size-3.5 text-muted-foreground" />
                </a>
              ))}
            </Card>
          )}
          <PrototypeNotice>Fictional demo profile. Links point to placeholder accounts and are not ownership-verified.</PrototypeNotice>
        </aside>
      </div>
    </div>
  )
}
