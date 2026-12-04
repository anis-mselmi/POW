import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount } from '@/hooks/use-session'
import { RECRUITMENT_STAGES } from '@/lib/workflow'
import { STAGE_LABEL } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { RubricBars } from '@/components/shared/RubricBars'
import { CertificateDocument } from '@/components/shared/CertificateDocument'
import { FigmaIcon, GithubIcon, GitlabIcon, LinkedinIcon, Wordmark } from '@/components/brand/BrandIcons'

function Section({ id, n, eyebrow, title, intro, children, tinted }: { id?: string; n: string; eyebrow: string; title: ReactNode; intro?: ReactNode; children: ReactNode; tinted?: boolean }) {
  return (
    <section id={id} className={tinted ? 'border-y border-foreground/15 bg-foreground/[0.03]' : ''}>
      <div className="mx-auto max-w-7xl scroll-mt-20 px-4 py-24 sm:px-6">
        <motion.div initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.45 }} className="mb-12 grid gap-6 lg:grid-cols-[180px_1fr]">
          <div className="eyebrow pt-2 text-foreground">
            § {n} <span className="text-muted-foreground">— {eyebrow}</span>
          </div>
          <div className="max-w-3xl">
            <h2 className="text-4xl font-bold leading-[1.02] tracking-[-0.035em] sm:text-5xl">{title}</h2>
            {intro && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-foreground/70">{intro}</p>}
          </div>
        </motion.div>
        {children}
      </div>
    </section>
  )
}

export function HowItWorks() {
  const steps = [
    ['Discover', 'Browse scoped problems from real engineering teams, ranked by an explainable match score — AI embeddings in live mode.'],
    ['Qualify', 'Pass a short, timed technical quiz. It only unlocks the workspace; it never counts as a hiring decision.'],
    ['Contribute', 'Solve it in your own repository. Submit the pull request — in live mode the API checks it against your connected GitHub account.'],
    ['Get recognised', 'Company engineers score the work on a six-part rubric, approve a certificate, and can invite you to interview.'],
  ]
  return (
    <Section id="how" n="01" eyebrow="How it works" title="From a real problem to a real offer.">
      <ol className="grid border-t border-foreground/80 md:grid-cols-4">
        {steps.map(([t, d], i) => (
          <li key={t} className="border-b border-foreground/15 py-7 pr-6 md:border-b-0 md:border-r md:pl-6 md:first:pl-0 md:last:border-r-0">
            <div className="font-mono text-[13px] text-muted-foreground">0{i + 1}</div>
            <h3 className="mt-6 text-2xl font-bold tracking-tight">{t}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-foreground/70">{d}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}

export function Problems() {
  const rows = [
    ['A CV and a famous employer', 'A merged pull request on a real codebase'],
    ['Unpaid take-home with no deadline', 'Compensation and an effort cap, shown up front'],
    ['Silence after you submit', 'A written rubric review from the team’s engineers'],
    ['“We’ll keep your profile on file”', 'A recruiter pipeline built on accepted work'],
    ['Referrals decide the first interview', 'Evidence decides it — and it is portable'],
  ]
  return (
    <Section n="02" eyebrow="The problem" title={<>Hiring still runs on <span className="font-[family-name:var(--font-serif)] font-medium italic">proxies</span> for skill.</>} intro="POW swaps each proxy for a piece of evidence that a company engineer has actually looked at." tinted>
      <div className="overflow-hidden rounded-lg border border-foreground/20 bg-card">
        <div className="grid grid-cols-2 border-b border-foreground/20 bg-foreground text-background">
          <div className="eyebrow px-5 py-3 text-background/70">Today — proxies</div>
          <div className="eyebrow border-l border-background/20 px-5 py-3 text-marker">POW — evidence</div>
        </div>
        {rows.map(([a, b]) => (
          <div key={a} className="grid grid-cols-2 border-b border-foreground/10 last:border-0">
            <div className="px-5 py-4 text-[15px] text-foreground/55 line-through decoration-foreground/25">{a}</div>
            <div className="border-l border-foreground/10 px-5 py-4 text-[15px] font-medium">{b}</div>
          </div>
        ))}
      </div>
    </Section>
  )
}

function Column({ id, kicker, title, items, cta, to }: { id: string; kicker: string; title: string; items: [string, string][]; cta: string; to: string }) {
  return (
    <div id={id} className="scroll-mt-20">
      <div className="eyebrow text-foreground">{kicker}</div>
      <h3 className="mt-3 text-3xl font-bold tracking-tight">{title}</h3>
      <ul className="mt-8 divide-y divide-foreground/10 border-y border-foreground/15">
        {items.map(([t, d]) => (
          <li key={t} className="grid gap-1 py-4 sm:grid-cols-[180px_1fr]">
            <span className="font-semibold">{t}</span>
            <span className="text-foreground/70">{d}</span>
          </li>
        ))}
      </ul>
      <Link to={to} className="mt-6 inline-flex items-center gap-1.5 font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
        {cta} <ArrowRight className="size-4" />
      </Link>
    </div>
  )
}

export function Audiences() {
  return (
    <Section n="03" eyebrow="Who it is for" title="Two sides, one source of truth.">
      <div className="grid gap-16 lg:grid-cols-2">
        <Column
          id="engineers"
          kicker="Engineers"
          title="Build a record companies trust."
          to="/select-role"
          cta="Try it as an engineer"
          items={[
            ['Explainable matching', 'See which of your skills matter for a challenge — and which to learn next.'],
            ['Transparent pay', 'Compensation and maximum effort are on every card.'],
            ['Real feedback', 'Every decision comes with rubric scores and written notes.'],
            ['Portable proof', 'Certificates with a public verification page, and a portfolio.'],
          ]}
        />
        <Column
          id="companies"
          kicker="Companies"
          title="Hire from evidence, not keywords."
          to="/company/challenges/new"
          cta="Post a challenge"
          items={[
            ['Scoped challenges', 'Quizzes, criteria, milestones and an effort cap in one form.'],
            ['Pre-qualified pool', 'Only engineers who pass your quiz can submit.'],
            ['Checked evidence', 'PR authorship, merge and review status pulled from GitHub.'],
            ['Built-in pipeline', 'Shortlist and invite straight from accepted work.'],
          ]}
        />
      </div>
    </Section>
  )
}

export function MarketplacePreview() {
  const challenges = useAppStore((s) => s.challenges)
  const companies = useAppStore((s) => s.companies)
  const count = useApplicantCount()
  const preview = challenges.filter((c) => c.status === 'published').slice(0, 6)
  return (
    <Section id="marketplace" n="04" eyebrow="Marketplace" title="Real problems, from real teams." intro="The companies and projects below are fictional demo data — clearly labelled as such." tinted>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {preview.map((c, i) => (
          <ChallengeCard key={c.id} challenge={c} company={companies.find((x) => x.id === c.companyId)} applicants={count(c)} index={i} />
        ))}
      </div>
      <div className="mt-10">
        <Button asChild size="lg" className="h-12 rounded-[3px] bg-foreground px-6 text-background hover:bg-foreground/85">
          <Link to="/challenges">
            Browse all {challenges.filter((c) => c.status === 'published').length} challenges <ArrowRight />
          </Link>
        </Button>
      </div>
    </Section>
  )
}

export function QualificationAndReview() {
  return (
    <Section n="05" eyebrow="Qualification & review" title="Fair gates. Supervised reviews." intro="Short objective quizzes protect reviewers’ time. Company engineers then evaluate every contribution on the same transparent rubric.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-foreground/20 bg-card p-6">
          <div className="flex items-center justify-between font-mono text-xs">
            <span className="eyebrow text-foreground">React qualification · Q4 / 6</span>
            <span className="tabular-nums">05:42</span>
          </div>
          <p className="mt-5 text-lg font-semibold">Clicking the button once increments count by how much?</p>
          <pre className="mt-4 overflow-x-auto rounded-[3px] bg-navy p-4 font-mono text-[13px] leading-relaxed text-[#e9e6dd]">{`setCount(count + 1)\nsetCount(count + 1)\nsetCount(count + 1)`}</pre>
          <div className="mt-4 grid grid-cols-4 gap-2 font-mono text-sm">
            {['1', '2', '3', '0'].map((o, i) => (
              <div key={o} className={`rounded-[3px] border px-3 py-2.5 text-center ${i === 0 ? 'border-foreground bg-foreground text-background' : 'border-foreground/20'}`}>
                {o}
              </div>
            ))}
          </div>
          <p className="mt-5 text-sm text-foreground/60">70% to pass · 3 attempts · explanations after you submit.</p>
        </div>
        <div className="rounded-lg border border-foreground/20 bg-card p-6">
          <div className="eyebrow mb-5 text-foreground">Reviewer rubric · NovaGrid Systems (demo)</div>
          <RubricBars scores={{ correctness: 5, codeQuality: 5, problemSolving: 5, testing: 4, documentation: 5, communication: 4 }} />
          <blockquote className="mt-5 border-l-[3px] border-marker pl-4 font-[family-name:var(--font-serif)] text-lg italic leading-snug text-foreground/80">
            “Great measurements and a very clean PR. The Redis TTL trade-off was well argued.”
          </blockquote>
        </div>
      </div>
    </Section>
  )
}

export function IntegrationsConcept() {
  const items = [
    { icon: GithubIcon, name: 'GitHub', text: 'OAuth (read:user). Imports public repos, PRs and commits; checks submitted PRs for author, merge and review status.' },
    { icon: FigmaIcon, name: 'Figma', text: 'OAuth. Reads file metadata and version history you can access. Access is never treated as proof of authorship.' },
    { icon: LinkedinIcon, name: 'LinkedIn', text: 'OpenID Connect identity only (name, verified email). Manually entered profile URLs are labelled unverified.' },
    { icon: GitlabIcon, name: 'GitLab', text: 'Not connected yet. GitLab links can be submitted as evidence, but they are not checked automatically.' },
  ]
  return (
    <Section n="06" eyebrow="Integrations" title="Your work stays where it lives." intro="In live mode these are real OAuth connections with encrypted, server-side tokens. In demo mode they are clearly marked as simulated." tinted>
      <div className="grid divide-y divide-foreground/15 border-y border-foreground/15 md:grid-cols-4 md:divide-x md:divide-y-0">
        {items.map((i) => (
          <div key={i.name} className="py-6 md:px-6 md:first:pl-0">
            <i.icon className="size-6" />
            <h3 className="mt-5 text-xl font-bold">{i.name}</h3>
            <p className="mt-2 text-sm leading-relaxed text-foreground/70">{i.text}</p>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function CertificatesAndRecruitment() {
  const cert = useAppStore((s) => s.certificates.find((c) => c.id === 'POW-2026-0398'))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === cert?.engineerId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === cert?.companyId))
  return (
    <Section n="07" eyebrow="Recognition" title="Accepted work that opens doors." intro="Certificates are issued only after a contribution is accepted and a reviewer from the issuing company approves it. Nobody is ever marked hired automatically.">
      <div className="grid items-start gap-12 lg:grid-cols-[1.3fr_1fr]">
        {cert && (
          <CertificateDocument
            certificate={{
              publicId: cert.id,
              engineerName: engineer?.fullName ?? '',
              companyName: company?.name ?? '',
              challengeTitle: cert.challengeTitle,
              summary: cert.summary,
              technologies: cert.technologies,
              reviewerName: cert.reviewerName,
              overallScore: cert.overallScore,
              issuedAt: cert.issuedAt,
              verifyUrl: `${window.location.origin}/verify/${cert.id}`,
              synthetic: true,
            }}
          />
        )}
        <div>
          <div className="eyebrow text-foreground">Recruitment stages</div>
          <ol className="mt-4 border-t border-foreground/80">
            {RECRUITMENT_STAGES.map((s, i) => (
              <li key={s} className="flex items-baseline gap-3 border-b border-foreground/10 py-3">
                <span className="w-6 font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
                <span className={s === 'hired' ? 'marker font-semibold' : 'font-medium'}>{STAGE_LABEL[s]}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-sm text-foreground/60">Certificate verification in this prototype reads stored records; it is not cryptographic proof.</p>
        </div>
      </div>
    </Section>
  )
}

const FAQ = [
  ['Is POW a real platform?', 'It is a hackathon prototype with two explicit modes. Demo mode runs entirely in your browser with fictional data. Live mode adds a real backend: authenticated accounts, Gemini-powered matching, OAuth integrations, company verification and moderation records.'],
  ['Are challenges unpaid work?', 'Every challenge shows compensation and a maximum effort. Only open-source challenges may be unpaid, and unpaid challenges above 8 hours are flagged for moderators.'],
  ['Is the matching real AI?', 'In live mode, yes: profiles and challenges are embedded with Google’s gemini-embedding-001 and compared semantically, combined with explicit eligibility and difficulty rules. If the AI provider is unavailable, a rule-based fallback is used and labelled as such. Demo mode always uses the rule-based algorithm.'],
  ['Does a merged pull request prove I wrote it?', 'No. In live mode we check that the PR was opened by your OAuth-connected GitHub account and record merge and review status — but company review remains mandatory.'],
  ['Can a certificate be verified independently?', 'Not yet. The verification page reads POW’s own records. A production version would need signed credentials and a trusted issuer registry.'],
  ['Does passing a quiz mean I am hired?', 'No. Quizzes only unlock a challenge workspace. Hiring decisions are always made by a recruiter.'],
]

export function FaqSection() {
  return (
    <Section id="faq" n="08" eyebrow="FAQ" title="Questions, answered plainly." tinted>
      <Accordion type="single" collapsible className="max-w-3xl border-t border-foreground/80">
        {FAQ.map(([q, a]) => (
          <AccordionItem key={q} value={q} className="border-foreground/15">
            <AccordionTrigger className="py-5 text-left text-base font-semibold hover:no-underline">{q}</AccordionTrigger>
            <AccordionContent className="pb-5 text-[15px] leading-relaxed text-foreground/70">{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  )
}

export function CtaAndFooter() {
  return (
    <>
      <section className="bg-foreground text-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-24 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
          <h2 className="max-w-3xl text-5xl font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-6xl">
            Walk the whole flow in <span className="text-marker">five minutes.</span>
          </h2>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 rounded-[3px] bg-marker px-6 text-[#17181b] hover:bg-marker/90">
              <Link to="/select-role">Launch the demo</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 rounded-[3px] border-background/30 bg-transparent px-6 text-background hover:bg-background/10 hover:text-background">
              <Link to="/verify/POW-2026-0398">
                Verify a certificate <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </div>
      </section>
      <footer className="border-t border-foreground/15">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 text-sm sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1.5fr]">
          <div className="space-y-3">
            <Wordmark className="h-8" />
            <p className="text-foreground/60">Prove your skills. Solve real problems. Get hired.</p>
          </div>
          <div>
            <div className="eyebrow">Product</div>
            <ul className="mt-3 space-y-2">
              <li><Link to="/challenges" className="hover:underline">Challenges</Link></li>
              <li><a href="/#how" className="hover:underline">How it works</a></li>
              <li><Link to="/verify/POW-2026-0412" className="hover:underline">Verify a certificate</Link></li>
            </ul>
          </div>
          <div>
            <div className="eyebrow">Demo</div>
            <ul className="mt-3 space-y-2">
              <li><Link to="/select-role" className="hover:underline">Demo accounts</Link></li>
              <li><Link to="/register" className="hover:underline">Create a demo account</Link></li>
              <li><Link to="/portfolio/e-yasmine" className="hover:underline">Sample portfolio</Link></li>
            </ul>
          </div>
          <div className="text-foreground/60">
            <div className="eyebrow">About this prototype</div>
            <p className="mt-3">All companies, people and records in demo mode are fictional. Verification badges on demo companies are labelled “demo”.</p>
          </div>
        </div>
        <div className="border-t border-foreground/15 py-4 text-center font-mono text-[11px] uppercase tracking-wider text-muted-foreground">© 2026 POW · hackathon prototype</div>
      </footer>
    </>
  )
}
