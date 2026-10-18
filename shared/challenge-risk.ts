/**
 * Transparent, rule-based risk indicators for challenge postings and submissions.
 * Pure functions shared by the server (live checks) and the frontend (demo-data scan).
 * Indicators inform human moderators; they never block or penalise anyone automatically.
 */

export type RiskLevel = 'low' | 'medium' | 'high'

export interface RiskIndicator {
  rule: string
  risk: RiskLevel
  reason: string
  evidence: Record<string, string | number | boolean | string[]>
}

export interface ChallengeLike {
  id: string
  companyId: string
  title: string
  summary: string
  description: string
  category: 'hiring' | 'paid' | 'open-source'
  compensation: { type: 'paid' | 'unpaid' | 'bounty'; amount: number }
  maxEffortHours: number
  estimatedHours: number
  recruitmentOpportunity: boolean
  vacancyId?: string
  status?: string
}

export interface SubmissionLike {
  id: string
  challengeId: string
  engineerId: string
  prUrl: string
  figmaUrl: string
  repoUrl: string
  explanation: string
}

const PAYMENT_PATTERNS: [RegExp, string][] = [
  [/\b(registration|application|processing|training|onboarding)\s+fee\b/i, 'asks candidates to pay a fee'],
  [/\b(western union|moneygram|gift ?cards?|crypto(currency)?|bitcoin|usdt)\b/i, 'mentions an untraceable payment method'],
  [/\b(pay|send|transfer)\b.{0,40}\b(deposit|upfront|in advance)\b/i, 'requests an upfront payment'],
  [/\b(whatsapp|telegram)\b.{0,40}\b(contact|message|reach)\b/i, 'moves contact off-platform'],
]

const MISLEADING_PATTERNS: [RegExp, string][] = [
  [/\bguaranteed? (job|hire|offer|placement)\b/i, 'promises a guaranteed job'],
  [/\b(no interview|instant hire|hired immediately)\b/i, 'promises hiring without evaluation'],
]

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2))

export function jaccard(a: string, b: string): number {
  const A = words(a)
  const B = words(b)
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter / (A.size + B.size - inter)
}

export const UNPAID_EFFORT_LIMIT_HOURS = 8

export function challengeIndicators(c: ChallengeLike, others: ChallengeLike[] = []): RiskIndicator[] {
  const out: RiskIndicator[] = []
  const text = `${c.title}\n${c.summary}\n${c.description}`
  for (const [re, label] of PAYMENT_PATTERNS) {
    const m = text.match(re)
    if (m) out.push({ rule: 'external-payment-request', risk: 'high', reason: `Challenge text ${label}.`, evidence: { match: m[0] } })
  }
  for (const [re, label] of MISLEADING_PATTERNS) {
    const m = text.match(re)
    if (m) out.push({ rule: 'misleading-opportunity', risk: 'medium', reason: `Challenge text ${label}.`, evidence: { match: m[0] } })
  }
  if (c.category === 'hiring' && !c.vacancyId) {
    out.push({ rule: 'hiring-without-vacancy', risk: 'low', reason: 'Labelled as a hiring challenge but not linked to a vacancy.', evidence: { category: c.category } })
  }
  const unpaid = c.compensation.type === 'unpaid' || c.compensation.amount === 0
  if (unpaid && c.maxEffortHours > UNPAID_EFFORT_LIMIT_HOURS) {
    out.push({
      rule: 'excessive-unpaid-workload',
      risk: c.maxEffortHours > 2 * UNPAID_EFFORT_LIMIT_HOURS ? 'high' : 'medium',
      reason: `Unpaid challenge with an effort cap of ${c.maxEffortHours}h (policy limit ${UNPAID_EFFORT_LIMIT_HOURS}h).`,
      evidence: { maxEffortHours: c.maxEffortHours },
    })
  }
  if (c.maxEffortHours > c.estimatedHours * 2.5) {
    out.push({ rule: 'effort-cap-inconsistent', risk: 'low', reason: `Effort cap (${c.maxEffortHours}h) is far above the estimate (${c.estimatedHours}h).`, evidence: { estimatedHours: c.estimatedHours, maxEffortHours: c.maxEffortHours } })
  }
  const dupes = others.filter((o) => o.id !== c.id && o.companyId === c.companyId && jaccard(`${o.title} ${o.summary}`, `${c.title} ${c.summary}`) >= 0.7)
  if (dupes.length) {
    out.push({
      rule: 'duplicate-challenge-posting',
      risk: dupes.length >= 2 ? 'medium' : 'low',
      reason: `Near-identical to ${dupes.length} other posting${dupes.length === 1 ? '' : 's'} from the same company.`,
      evidence: { duplicates: dupes.map((d) => d.id) },
    })
  }
  return out
}

const normUrl = (u: string) => u.trim().toLowerCase().replace(/[#?].*$/, '').replace(/\/+$/, '')

export function submissionIndicators(subs: SubmissionLike[]): (RiskIndicator & { submissionIds: string[] })[] {
  const out: (RiskIndicator & { submissionIds: string[] })[] = []
  const byEvidence = new Map<string, SubmissionLike[]>()
  for (const s of subs) for (const u of [s.prUrl, s.figmaUrl].filter(Boolean)) byEvidence.set(normUrl(u), [...(byEvidence.get(normUrl(u)) ?? []), s])
  for (const [url, list] of byEvidence) {
    const engineers = new Set(list.map((s) => s.engineerId))
    const challenges = new Set(list.map((s) => s.challengeId))
    if (engineers.size > 1) {
      out.push({ rule: 'evidence-claimed-by-multiple-engineers', risk: 'high', reason: `The same evidence link was submitted by ${engineers.size} different engineers.`, evidence: { url }, submissionIds: list.map((s) => s.id) })
    } else if (challenges.size > 1) {
      out.push({ rule: 'evidence-reused-across-challenges', risk: 'medium', reason: `One engineer reused the same evidence for ${challenges.size} different challenges.`, evidence: { url }, submissionIds: list.map((s) => s.id) })
    }
  }
  const byText = new Map<string, SubmissionLike[]>()
  for (const s of subs) {
    const key = s.explanation.trim().toLowerCase().replace(/\s+/g, ' ')
    if (key.length >= 40) byText.set(key, [...(byText.get(key) ?? []), s])
  }
  for (const list of byText.values()) {
    if (list.length > 1) out.push({ rule: 'identical-submission-text', risk: 'medium', reason: `${list.length} submissions share an identical technical explanation.`, evidence: { engineers: [...new Set(list.map((s) => s.engineerId))] }, submissionIds: list.map((s) => s.id) })
  }
  return out
}
