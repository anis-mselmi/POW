import { z } from 'zod'
import type { Db } from '../database/db.js'
import { cosine, embedCached, type EmbeddingStats } from './embeddings.js'
import type { EmbeddingProvider } from './provider.js'

export const ALGORITHM_VERSION = 'hybrid-v2'

/**
 * Calibration (gemini-embedding-001, 768d, measured 2026-10-18):
 *  - profile (RETRIEVAL_QUERY) vs challenge (RETRIEVAL_DOCUMENT): relevant ≈ 0.65–0.70, unrelated ≈ 0.50–0.56
 *  - "experience in <skill>" query vs challenge document: relevant ≈ 0.64–0.74, unrelated ≈ 0.53–0.63
 *    (measured on the 12 seed challenges; noise reached 0.638, hence the 0.635 threshold plus listed-technology override)
 * Bare skill-name-to-skill-name similarity is NOT discriminative (Figma~Java 0.82), so it is not used.
 */
export const THRESHOLDS = {
  profileLow: 0.5,
  profileHigh: 0.72,
  skillRelevant: 0.635,
  skillStrong: 0.66,
  skillLow: 0.55,
  skillHigh: 0.7,
}

const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'] as const
const LEVEL_WEIGHT: Record<(typeof LEVELS)[number], number> = { beginner: 0.55, intermediate: 0.75, advanced: 0.9, expert: 1 }
const WEIGHTS = { semantic: 0.45, skills: 0.25, coverage: 0.1, difficulty: 0.1, interests: 0.1 }

const str = (max: number) => z.string().trim().max(max)

export const profileSchema = z.object({
  id: str(64),
  headline: str(160).default(''),
  specialization: str(40),
  skills: z.array(z.object({ name: str(40).min(1), level: z.enum(LEVELS) })).max(30),
  interests: z.array(str(40)).max(10).default([]),
  preferredDifficulty: z.enum(LEVELS),
  availability: z.enum(['open-to-work', 'freelance', 'internship', 'not-available']),
  demonstratedSkills: z.array(str(40)).max(30).default([]),
})

export const challengeSchema = z.object({
  id: str(64),
  title: str(140).min(1),
  summary: str(300).default(''),
  description: str(4000).default(''),
  field: str(40),
  category: z.enum(['hiring', 'paid', 'open-source']),
  difficulty: z.enum(LEVELS),
  technologies: z.array(str(40)).max(20),
  requirements: z.array(str(200)).max(15).default([]),
  deadline: z.string().datetime(),
  status: z.enum(['draft', 'published', 'archived']),
})

export type MatchProfile = z.infer<typeof profileSchema>
export type MatchChallenge = z.infer<typeof challengeSchema>

export type SkillEvidence = 'verified' | 'demo-record' | 'self-declared'

export interface MatchResult {
  challengeId: string
  subjectId: string
  eligible: boolean
  ineligibleReasons: string[]
  score: number
  source: 'ai'
  algorithm: string
  model: string
  semanticSimilarity: number
  components: { key: keyof typeof WEIGHTS; label: string; value: number; weight: number }[]
  relevantSkills: { name: string; similarity: number; strength: 'strong' | 'related'; evidence: SkillEvidence }[]
  directMatches: string[]
  missing: string[]
  explanation: string
}

/** Only professional fields are embedded: name, location, university and biography are deliberately excluded. */
export function profileText(p: MatchProfile): string {
  return [
    'Engineering profile.',
    `Specialization: ${p.specialization}.`,
    p.headline && `Headline: ${p.headline}.`,
    `Skills: ${p.skills.map((s) => `${s.name} (${s.level})`).join(', ') || 'none listed'}.`,
    p.interests.length ? `Interested in: ${p.interests.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export function challengeText(c: MatchChallenge): string {
  return [`${c.title}.`, c.summary, c.description, `Technologies: ${c.technologies.join(', ')}.`, c.requirements.length ? `Requirements: ${c.requirements.join('; ')}.` : '']
    .filter(Boolean)
    .join(' ')
    .slice(0, 2500)
}

export const skillQuery = (skill: string) => `An engineer with hands-on experience in ${skill}.`

const norm = (s: string) => s.trim().toLowerCase()

/** Deterministic coverage aliases: a listed technology counts as covered by these more specific skills. */
export const COVERED_BY: Record<string, string[]> = {
  sql: ['postgresql', 'mysql', 'sqlite', 'sql server'],
  'docker compose': ['docker'],
  'machine learning': ['pytorch', 'tensorflow', 'scikit-learn'],
  javascript: ['typescript'],
}

export function coveredBy(tech: string, skills: Set<string>): string | null {
  const t = norm(tech)
  if (skills.has(t)) return tech
  return (COVERED_BY[t] ?? []).find((alt) => skills.has(alt)) ?? null
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const rescale = (x: number, lo: number, hi: number) => clamp01((x - lo) / (hi - lo))
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d

export function eligibility(c: MatchChallenge, now: Date): string[] {
  const reasons: string[] = []
  if (c.status !== 'published') reasons.push('Challenge is not published')
  if (new Date(c.deadline).getTime() <= now.getTime()) reasons.push('Application deadline has passed')
  return reasons
}

function difficultyFit(p: MatchProfile, c: MatchChallenge) {
  const gap = Math.abs(LEVELS.indexOf(p.preferredDifficulty) - LEVELS.indexOf(c.difficulty))
  return [1, 0.7, 0.35, 0.1][gap]
}

function interestFit(p: MatchProfile, c: MatchChallenge) {
  if (norm(p.specialization) === norm(c.field)) return 1
  const idx = p.interests.map(norm).indexOf(norm(c.field))
  return idx === 0 ? 1 : idx > 0 ? 0.85 : 0.3
}

function evidenceFor(skill: string, demonstrated: Set<string>, verified: Set<string>): SkillEvidence {
  if (verified.has(norm(skill))) return 'verified'
  if (demonstrated.has(norm(skill))) return 'demo-record'
  return 'self-declared'
}

const EVIDENCE_WEIGHT: Record<SkillEvidence, number> = { verified: 1, 'demo-record': 0.95, 'self-declared': 0.85 }

function explain(r: Omit<MatchResult, 'explanation'>, c: MatchChallenge): string {
  const parts: string[] = []
  const strong = r.relevantSkills.filter((s) => s.strength === 'strong').map((s) => s.name)
  const related = r.relevantSkills.filter((s) => s.strength === 'related').map((s) => s.name)
  parts.push(
    r.semanticSimilarity >= 0.62
      ? `Your profile is semantically close to this challenge (similarity ${r.semanticSimilarity.toFixed(2)}).`
      : `Your profile is only loosely related to this challenge (similarity ${r.semanticSimilarity.toFixed(2)}).`,
  )
  if (strong.length) parts.push(`${strong.join(', ')} ${strong.length === 1 ? 'is' : 'are'} directly relevant to the problem described.`)
  if (related.length) parts.push(`${related.join(', ')} ${related.length === 1 ? 'is' : 'are'} related.`)
  if (r.missing.length) parts.push(`Listed but not on your profile: ${r.missing.join(', ')}.`)
  if (r.relevantSkills.length && r.relevantSkills.every((s) => s.evidence === 'self-declared')) parts.push('All relevant skills are self-declared; none are backed by verified contributions yet.')
  parts.push(`The challenge is ${c.difficulty}.`)
  return parts.join(' ')
}

export async function scorePairs(
  db: Db,
  provider: EmbeddingProvider,
  profiles: MatchProfile[],
  challenges: MatchChallenge[],
  opts: { now?: Date; verifiedSkills?: Map<string, Set<string>> } = {},
): Promise<{ results: MatchResult[]; stats: EmbeddingStats }> {
  const now = opts.now ?? new Date()
  const stats: EmbeddingStats = { requested: 0, fromCache: 0, generated: 0 }
  const docs = await embedCached(db, provider, challenges.map(challengeText), 'RETRIEVAL_DOCUMENT', stats)
  const profVecs = await embedCached(db, provider, profiles.map(profileText), 'RETRIEVAL_QUERY', stats)
  const allSkills = [...new Set(profiles.flatMap((p) => p.skills.map((s) => s.name)))]
  const skillVecs = new Map<string, number[]>()
  if (allSkills.length) {
    const v = await embedCached(db, provider, allSkills.map(skillQuery), 'RETRIEVAL_QUERY', stats)
    allSkills.forEach((s, i) => skillVecs.set(s, v[i]))
  }

  const results: MatchResult[] = []
  profiles.forEach((p, pi) => {
    const demonstrated = new Set(p.demonstratedSkills.map(norm))
    const verified = opts.verifiedSkills?.get(p.id) ?? new Set<string>()
    const skillNames = new Set(p.skills.map((s) => norm(s.name)))
    challenges.forEach((c, ci) => {
      const reasons = eligibility(c, now)
      const semantic = cosine(profVecs[pi], docs[ci])
      const skillSims = p.skills
        .map((s) => ({ s, sim: cosine(skillVecs.get(s.name)!, docs[ci]) }))
        .sort((a, b) => b.sim - a.sim)
      const listed = new Set(c.technologies.map(norm))
      const relevant = skillSims.filter((x) => x.sim >= THRESHOLDS.skillRelevant || listed.has(norm(x.s.name)))
      const top = skillSims.slice(0, 3)
      const skillScore =
        top.reduce((sum, x) => sum + rescale(x.sim, THRESHOLDS.skillLow, THRESHOLDS.skillHigh) * LEVEL_WEIGHT[x.s.level] * EVIDENCE_WEIGHT[evidenceFor(x.s.name, demonstrated, verified)], 0) / 3
      const directMatches = c.technologies.filter((t) => coveredBy(t, skillNames))
      const coverage = c.technologies.length ? directMatches.length / c.technologies.length : 0
      const values = {
        semantic: rescale(semantic, THRESHOLDS.profileLow, THRESHOLDS.profileHigh),
        skills: skillScore,
        coverage,
        difficulty: difficultyFit(p, c),
        interests: interestFit(p, c),
      }
      const total = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce((s, k) => s + values[k] * WEIGHTS[k], 0)
      const base: Omit<MatchResult, 'explanation'> = {
        challengeId: c.id,
        subjectId: p.id,
        eligible: reasons.length === 0,
        ineligibleReasons: reasons,
        score: Math.round(total * 100),
        source: 'ai',
        algorithm: ALGORITHM_VERSION,
        model: provider.model,
        semanticSimilarity: round(semantic),
        components: [
          { key: 'semantic', label: 'Semantic profile ↔ challenge similarity', value: round(values.semantic), weight: WEIGHTS.semantic },
          { key: 'skills', label: 'Relevance of your strongest skills', value: round(values.skills), weight: WEIGHTS.skills },
          { key: 'coverage', label: 'Listed technologies you already have', value: round(values.coverage), weight: WEIGHTS.coverage },
          { key: 'difficulty', label: 'Difficulty fit', value: values.difficulty, weight: WEIGHTS.difficulty },
          { key: 'interests', label: 'Field / interest fit', value: values.interests, weight: WEIGHTS.interests },
        ],
        relevantSkills: relevant.slice(0, 6).map((x) => ({
          name: x.s.name,
          similarity: round(x.sim),
          strength: x.sim >= THRESHOLDS.skillStrong ? 'strong' : 'related',
          evidence: evidenceFor(x.s.name, demonstrated, verified),
        })),
        directMatches,
        missing: c.technologies.filter((t) => !coveredBy(t, skillNames)),
      }
      results.push({ ...base, explanation: explain(base, c) })
    })
  })
  return { results, stats }
}
