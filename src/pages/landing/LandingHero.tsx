import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { formatDate, rubricAverage } from '@/lib/format'
import { Button } from '@/components/ui/button'

const LEDGER: [string, string][] = [
  ['Compensation shown before you apply', 'always'],
  ['Effort capped per challenge', '≤ 40 h'],
  ['Reviewed by', 'company engineers'],
  ['Hiring decided by', 'humans, never a quiz'],
]

function ReceiptLine({ label, value, mark, delay }: { label: string; value: string; mark?: boolean; delay: number }) {
  return (
    <div className="rise flex items-baseline gap-2" style={{ animationDelay: `${delay}ms` }}>
      <span>{label}</span>
      <span className="leader" />
      <span className={mark ? 'marker font-semibold text-[#17181b]' : 'font-semibold'}>{value}</span>
    </div>
  )
}

function EvidenceReceipt() {
  const cert = useAppStore((s) => s.certificates.find((c) => c.id === 'POW-2026-0398'))
  const evaluation = useAppStore((s) => s.evaluations.find((e) => e.submissionId === cert?.submissionId))
  const company = useAppStore((s) => s.companies.find((c) => c.id === cert?.companyId))
  const engineer = useAppStore((s) => s.engineers.find((e) => e.id === cert?.engineerId))
  if (!cert) return null
  const perforation = 'radial-gradient(circle at 8px 0, transparent 6px, #000 6.5px) top / 16px 51% repeat-x, radial-gradient(circle at 8px 100%, transparent 6px, #000 6.5px) bottom / 16px 51% repeat-x'
  return (
    <div className="relative mx-auto w-full max-w-[380px] rotate-[1.5deg] transition-transform duration-500 hover:rotate-0">
      <div
        className="bg-[#fffdf7] px-7 py-9 [&_.leader]:border-[rgba(23,24,27,0.3)] font-mono text-[12.5px] leading-[1.9] text-[#17181b] shadow-[0_30px_60px_-30px_rgba(23,24,27,0.45)] dark:bg-[#f1ede3]"
        style={{ WebkitMask: perforation, mask: perforation }}
      >
        <div className="flex items-center justify-between text-[10.5px] uppercase tracking-[0.18em] text-[#66645d]">
          <span>Contribution record</span>
          <span>demo data</span>
        </div>
        <div className="mt-3 font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight tracking-tight">{cert.challengeTitle}</div>
        <div className="text-[#66645d]">
          {engineer?.fullName} → {company?.name}
        </div>
        <div className="my-4 border-t border-dashed border-[#17181b]/30" />
        <ReceiptLine label="Qualification quiz" value="100 / 100" delay={200} />
        <ReceiptLine label="Pull request #7" value="merged" delay={320} />
        <ReceiptLine label="p95 latency" value="1.8 s → 210 ms" delay={440} />
        <ReceiptLine label="Reviewer score" value={`${evaluation ? rubricAverage(evaluation.scores) : cert.overallScore} / 100`} delay={560} />
        <ReceiptLine label="Certificate" value={cert.id} mark delay={680} />
        <ReceiptLine label="Interview" value="accepted" delay={800} />
        <div className="my-4 border-t border-dashed border-[#17181b]/30" />
        <div className="flex items-end justify-between gap-4">
          <div className="text-[10.5px] leading-relaxed text-[#66645d]">
            Reviewed by {cert.reviewerName}
            <br />
            Issued {formatDate(cert.issuedAt)}
          </div>
          <div className="flex h-9 items-end gap-[2px]" aria-hidden>
            {cert.id
              .replace(/\D/g, '')
              .split('')
              .concat('3', '9', '1', '7', '2')
              .map((d, i) => (
                <span key={i} className="bg-[#17181b]" style={{ width: (Number(d) % 3) + 1, height: `${60 + ((Number(d) * 7) % 40)}%` }} />
              ))}
          </div>
        </div>
      </div>
      <Link
        to={`/verify/${cert.id}`}
        className="absolute -bottom-4 -left-4 rotate-[-4deg] bg-foreground px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-background transition-transform hover:rotate-0"
      >
        verify → /{cert.id}
      </Link>
    </div>
  )
}

export function LandingHero() {
  return (
    <section className="relative overflow-hidden border-b border-foreground/15">
      <div className="ruled absolute inset-0 opacity-60" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 md:pt-20 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <div className="eyebrow rise text-foreground">§ Proof of work, reviewed by the people who would hire you</div>
          <h1 className="rise mt-6 text-[clamp(2.75rem,7vw,5.6rem)] font-extrabold leading-[0.92] tracking-[-0.045em]" style={{ animationDelay: '80ms' }}>
            Your skills deserve more than a{' '}
            <span className="marker font-[family-name:var(--font-serif)] font-medium italic tracking-[-0.02em] text-[#17181b] dark:bg-none dark:text-marker">CV.</span>
          </h1>
          <p className="rise mt-7 max-w-xl text-lg leading-relaxed text-foreground/75" style={{ animationDelay: '160ms' }}>
            Prove your engineering abilities by solving real technical challenges from verified companies. Earn credible recognition and unlock genuine career opportunities.
          </p>
          <div className="rise mt-9 flex flex-wrap gap-3" style={{ animationDelay: '240ms' }}>
            <Button asChild size="lg" className="h-12 rounded-[3px] bg-foreground px-6 text-background hover:bg-foreground/85">
              <Link to="/challenges">
                Explore challenges <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 rounded-[3px] border-foreground/40 px-6">
              <Link to="/company/challenges/new">Post a challenge</Link>
            </Button>
          </div>
          <dl className="rise mt-12 max-w-md space-y-1.5 font-mono text-[12.5px]" style={{ animationDelay: '320ms' }}>
            {LEDGER.map(([k, v]) => (
              <div key={k} className="flex items-baseline gap-2">
                <dt className="text-foreground/70">{k}</dt>
                <span className="leader" />
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rise" style={{ animationDelay: '200ms' }}>
          <EvidenceReceipt />
        </div>
      </div>
    </section>
  )
}
