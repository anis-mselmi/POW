import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Briefcase,
  ClipboardCheck,
  Code2,
  FileQuestion,
  Gauge,
  GraduationCap,
  Hourglass,
  KanbanSquare,
  Layers,
  ListChecks,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  UserX,
  Wallet,
} from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useApplicantCount } from '@/hooks/use-session'
import { RECRUITMENT_STAGES } from '@/lib/workflow'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { ChallengeCard } from '@/components/shared/ChallengeCard'
import { RubricBars } from '@/components/shared/RubricBars'
import { StageBadge } from '@/components/shared/Pill'
import { CertificateDocument } from '@/components/shared/CertificateDocument'
import { FigmaIcon, GithubIcon, GitlabIcon, LinkedinIcon, Wordmark } from '@/components/brand/BrandIcons'
import { Progress } from '@/components/ui/progress'

function Section({ id, eyebrow, title, description, children, muted }: { id?: string; eyebrow: string; title: ReactNode; description?: ReactNode; children: ReactNode; muted?: boolean }) {
  return (
    <section id={id} className={muted ? 'border-y bg-muted/40' : ''}>
      <div className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6">
        <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.4 }} className="mb-10 max-w-2xl">
          <div className="text-sm font-medium text-primary">{eyebrow}</div>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
          {description && <p className="mt-3 text-muted-foreground">{description}</p>}
        </motion.div>
        {children}
      </div>
    </section>
  )
}

function Feature({ icon: Icon, title, children }: { icon: typeof Search; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" aria-hidden />
      </div>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  )
}

export function HowItWorks() {
  const steps = [
    { icon: Search, title: 'Discover', text: 'Browse real challenges from verified companies, ranked by an explainable match score.' },
    { icon: FileQuestion, title: 'Qualify', text: 'Pass a short, timed technical quiz to unlock the challenge workspace.' },
    { icon: Code2, title: 'Contribute', text: 'Solve the problem in your own repo and submit a pull request with your reasoning.' },
    { icon: Award, title: 'Get recognised & hired', text: 'Company engineers review your work, issue a certificate and invite you to interview.' },
  ]
  return (
    <Section id="how" eyebrow="How SkillBridge AI works" title="From real problem to real offer in four steps">
      <div className="grid gap-4 md:grid-cols-4">
        {steps.map((s, i) => (
          <Card key={s.title} className="relative gap-3 p-5">
            <span className="absolute right-4 top-4 font-mono text-xs text-muted-foreground">0{i + 1}</span>
            <div className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
              <s.icon className="size-5" aria-hidden />
            </div>
            <h3 className="font-semibold">{s.title}</h3>
            <p className="text-sm text-muted-foreground">{s.text}</p>
          </Card>
        ))}
      </div>
    </Section>
  )
}

export function Problems() {
  const problems = [
    { icon: UserX, title: 'CVs hide real ability', text: 'Graduates and career-changers without big-name employers get filtered out before anyone sees their work.' },
    { icon: Hourglass, title: 'Take-home tests are opaque', text: 'Unpaid, unbounded assignments disappear into a void with no feedback and no credit.' },
    { icon: Layers, title: 'Companies drown in noise', text: 'Hundreds of unverified applications per role, with no signal on who can actually ship.' },
    { icon: Scale, title: 'Access depends on network', text: 'Referrals and prestige decide who gets a first interview, not demonstrated skill.' },
  ]
  return (
    <Section eyebrow="The problem" title="Hiring still runs on proxies for skill" description="SkillBridge AI replaces proxies with evidence: scoped, compensated work reviewed by the engineers who would be your colleagues." muted>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {problems.map((p) => (
          <Card key={p.title} className="gap-2 p-5">
            <p.icon className="size-5 text-rose-500" aria-hidden />
            <h3 className="font-semibold">{p.title}</h3>
            <p className="text-sm text-muted-foreground">{p.text}</p>
          </Card>
        ))}
      </div>
    </Section>
  )
}

export function Audiences() {
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-20 sm:px-6 lg:grid-cols-2">
      <Card id="engineers" className="scroll-mt-20 gap-6 p-7">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <GraduationCap className="size-4" aria-hidden /> For engineers
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">Build a track record companies trust</h2>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Feature icon={Sparkles} title="Explainable matching">See why a challenge fits you — and which skill to build next.</Feature>
          <Feature icon={Wallet} title="Transparent pay">Compensation and effort caps are shown before you apply.</Feature>
          <Feature icon={ClipboardCheck} title="Real feedback">Every submission gets a rubric-based review from company engineers.</Feature>
          <Feature icon={Award} title="Portable proof">Certificates and a public portfolio you can share anywhere.</Feature>
        </div>
        <Button asChild variant="outline" className="w-fit">
          <Link to="/select-role">
            Try as an engineer <ArrowRight />
          </Link>
        </Button>
      </Card>
      <Card id="companies" className="scroll-mt-20 gap-6 p-7">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-teal">
            <Briefcase className="size-4" aria-hidden /> For companies
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">Hire from evidence, not keywords</h2>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Feature icon={ListChecks} title="Structured challenges">Publish scoped problems with quizzes, criteria and effort limits.</Feature>
          <Feature icon={Gauge} title="Pre-qualified candidates">Only engineers who pass your quiz can submit.</Feature>
          <Feature icon={ShieldCheck} title="Supervised reviews">Your engineers score submissions on a shared rubric.</Feature>
          <Feature icon={KanbanSquare} title="Built-in pipeline">Shortlist and invite directly from accepted contributions.</Feature>
        </div>
        <Button asChild variant="outline" className="w-fit">
          <Link to="/company/challenges/new">
            Post a challenge <ArrowRight />
          </Link>
        </Button>
      </Card>
    </div>
  )
}

export function MarketplacePreview() {
  const challenges = useAppStore((s) => s.challenges)
  const companies = useAppStore((s) => s.companies)
  const count = useApplicantCount()
  const preview = challenges.filter((c) => c.status === 'published').slice(0, 6)
  return (
    <Section id="marketplace" eyebrow="Challenge marketplace" title="Real problems from real engineering teams" description="All companies and projects shown are fictional demo data." muted>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {preview.map((c, i) => (
          <ChallengeCard key={c.id} challenge={c} company={companies.find((x) => x.id === c.companyId)} applicants={count(c)} index={i} />
        ))}
      </div>
      <div className="mt-8 text-center">
        <Button asChild size="lg">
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
    <Section eyebrow="Qualification & evaluation" title="Fair gates, supervised reviews" description="Short objective quizzes protect company reviewers' time. Company engineers then evaluate every accepted contribution on a transparent rubric.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="gap-4 p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <Timer className="size-4 text-primary" aria-hidden /> React qualification
            </div>
            <span className="font-mono text-sm text-muted-foreground">05:42</span>
          </div>
          <Progress value={66} className="h-1.5" />
          <div className="rounded-lg border bg-muted/40 p-4">
            <div className="text-xs text-muted-foreground">Question 4 of 6 · Code reading</div>
            <p className="mt-1 text-sm font-medium">Clicking the button once increments count by how much?</p>
            <pre className="mt-3 overflow-x-auto rounded-md bg-navy p-3 font-mono text-xs text-slate-200">{`setCount(count + 1)\nsetCount(count + 1)\nsetCount(count + 1)`}</pre>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              {['1', '2', '3', '0'].map((o, i) => (
                <div key={o} className={`rounded-md border px-3 py-2 ${i === 0 ? 'border-primary bg-primary/5 font-medium' : ''}`}>
                  {o}
                </div>
              ))}
            </div>
          </div>
          <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
            <li>• 70% to pass</li>
            <li>• 3 attempts max</li>
            <li>• Explanations after submit</li>
          </ul>
        </Card>
        <Card className="gap-4 p-6">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="size-4 text-teal" aria-hidden /> Company-supervised evaluation
          </div>
          <RubricBars scores={{ correctness: 5, codeQuality: 5, problemSolving: 5, testing: 4, documentation: 5, communication: 4 }} />
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">“Great measurements and a very clean PR. The Redis TTL trade-off was well argued.” — Staff Engineer, NovaGrid Systems (fictional)</p>
        </Card>
      </div>
    </Section>
  )
}

export function IntegrationsConcept() {
  const items = [
    { icon: GithubIcon, name: 'GitHub', text: 'Submit pull requests and link repositories as evidence.' },
    { icon: GitlabIcon, name: 'GitLab', text: 'Link merge requests and projects hosted on GitLab.' },
    { icon: FigmaIcon, name: 'Figma', text: 'Share design files for product and UX challenges.' },
    { icon: LinkedinIcon, name: 'LinkedIn', text: 'Point recruiters to your professional profile.' },
  ]
  return (
    <Section eyebrow="Integrations concept" title="Your work stays where it lives" description="In this prototype, integrations are link-based only: no OAuth, no ownership verification. A production version would use authenticated provider APIs." muted>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((i) => (
          <Card key={i.name} className="gap-3 p-5">
            <i.icon className="size-6" />
            <h3 className="font-semibold">{i.name}</h3>
            <p className="text-sm text-muted-foreground">{i.text}</p>
          </Card>
        ))}
      </div>
    </Section>
  )
}

export function CertificatesAndRecruitment() {
  const cert = useAppStore((s) => s.certificates.find((c) => c.id === 'SB-2026-0398'))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === cert?.engineerId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === cert?.companyId))
  return (
    <Section eyebrow="Recognition & recruitment" title="Verified contributions that open doors" description="Accepted work earns a company-approved certificate with a public verification page, and flows straight into the company’s recruitment pipeline.">
      <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
        {cert && <CertificateDocument certificate={cert} engineer={engineer} company={company} />}
        <div className="space-y-6">
          <Feature icon={BadgeCheck} title="Reviewer-approved certificates">
            Issued only after a contribution is accepted and a company reviewer explicitly approves it.
          </Feature>
          <Feature icon={ShieldCheck} title="Public verification page">
            Every certificate has a QR code and a /verify link. In this prototype, verification reads local demo data — it is not cryptographic proof.
          </Feature>
          <Feature icon={KanbanSquare} title="Direct recruitment pipeline">
            Recruiters move candidates through stages. Nobody is ever marked hired automatically.
          </Feature>
          <div className="flex flex-wrap gap-1.5">
            {RECRUITMENT_STAGES.map((s) => (
              <StageBadge key={s} stage={s} />
            ))}
          </div>
        </div>
      </div>
    </Section>
  )
}

const FAQ = [
  ['Is SkillBridge AI a real platform?', 'Not yet. This is an interactive frontend prototype. All companies, people, verifications, assessments and certificates are fictional and stored only in your browser’s localStorage.'],
  ['Are challenges unpaid work?', 'The concept requires every challenge to show compensation (paid, bounty, or clearly-labelled unpaid open-source) and a maximum effort cap. Engineers can report challenges that exceed their stated scope.'],
  ['Who owns the code I submit?', 'Ownership terms are displayed on each challenge. Open-source challenges use the project licence; paid contributions transfer rights only after acceptance and payment in the proposed model.'],
  ['Is the “AI matching” real machine learning?', 'No. The prototype uses a transparent, deterministic scoring algorithm over skills, difficulty, interests and availability. It is designed so a real recommendation service can replace it later.'],
  ['Can a certificate be verified independently?', 'In this prototype, the verification page reads the same local demo data. A production version would need signed credentials (e.g. W3C Verifiable Credentials) and a trusted issuer registry.'],
  ['Does passing a quiz mean I am hired?', 'No. Quizzes only unlock a challenge workspace. Hiring decisions are always made explicitly by a company recruiter.'],
]

export function FaqSection() {
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions, answered honestly" muted>
      <Accordion type="single" collapsible className="max-w-3xl">
        {FAQ.map(([q, a]) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger className="text-left">{q}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  )
}

export function CtaAndFooter() {
  return (
    <>
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl bg-navy px-8 py-14 text-center text-white">
          <div className="bg-grid absolute inset-0 opacity-30" aria-hidden />
          <div className="relative">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Ready to see it in action?</h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-300">Switch between engineer, company, reviewer, recruiter and admin demo accounts and walk the full flow end to end.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg" className="bg-white text-navy hover:bg-white/90">
                <Link to="/select-role">Launch the demo</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <Link to="/verify/SB-2026-0398">Verify a sample certificate</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
      <footer className="border-t">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:px-6 md:grid-cols-4">
          <div className="space-y-3">
            <Wordmark />
            <p className="text-muted-foreground">Prove Your Skills. Solve Real Problems. Get Hired.</p>
          </div>
          <div>
            <div className="font-medium">Product</div>
            <ul className="mt-2 space-y-1.5 text-muted-foreground">
              <li><Link to="/challenges" className="hover:text-foreground">Challenges</Link></li>
              <li><a href="/#how" className="hover:text-foreground">How it works</a></li>
              <li><Link to="/verify/SB-2026-0412" className="hover:text-foreground">Certificate verification</Link></li>
            </ul>
          </div>
          <div>
            <div className="font-medium">Demo</div>
            <ul className="mt-2 space-y-1.5 text-muted-foreground">
              <li><Link to="/select-role" className="hover:text-foreground">Demo accounts</Link></li>
              <li><Link to="/register" className="hover:text-foreground">Create a demo account</Link></li>
              <li><Link to="/portfolio/e-yasmine" className="hover:text-foreground">Sample portfolio</Link></li>
            </ul>
          </div>
          <div className="text-muted-foreground">
            <div className="font-medium text-foreground">About this prototype</div>
            <p className="mt-2">All companies, people and records are fictional. No real identities, integrations or credentials are verified.</p>
          </div>
        </div>
        <div className="border-t py-4 text-center text-xs text-muted-foreground">© 2026 SkillBridge AI — prototype for demonstration purposes.</div>
      </footer>
    </>
  )
}
