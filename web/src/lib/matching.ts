import type { Availability, Challenge, ChallengeCategory, Difficulty, EngineerProfile, MatchResult, Proficiency } from '@/types'

/**
 * Prototype recommendation algorithm — deterministic weighted scoring, not machine learning.
 * Swap `computeMatch` for a call to a real recommendation service behind the same signature.
 */

const LEVEL_WEIGHT: Record<Proficiency, number> = { beginner: 0.5, intermediate: 0.75, advanced: 0.9, expert: 1 }
const DIFFICULTY_ORDER: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'expert']
const DIFFICULTY_FIT = [1, 0.7, 0.35, 0.1]

const AVAILABILITY_FIT: Record<Availability, Record<ChallengeCategory, number>> = {
  'open-to-work': { hiring: 1, paid: 0.9, 'open-source': 0.8 },
  freelance: { hiring: 0.7, paid: 1, 'open-source': 0.9 },
  internship: { hiring: 0.9, paid: 0.8, 'open-source': 1 },
  'not-available': { hiring: 0.3, paid: 0.3, 'open-source': 0.5 },
}

const ALIASES: Record<string, string[]> = {
  postgresql: ['sql'],
  sql: ['postgresql'],
  'docker compose': ['docker'],
  'spring boot': [],
  'machine learning': ['pytorch'],
  junit: ['java'],
  'react router': ['react'],
  'testing library': ['react'],
  'node.js': ['typescript'],
}

const WEIGHTS = { skills: 0.55, difficulty: 0.15, interests: 0.15, availability: 0.15 }

const norm = (s: string) => s.trim().toLowerCase()

function skillWeight(profile: EngineerProfile, tech: string): number {
  const t = norm(tech)
  const direct = profile.skills.find((s) => norm(s.name) === t)
  if (direct) return LEVEL_WEIGHT[direct.level]
  const related = (ALIASES[t] ?? [])
    .map((alias) => profile.skills.find((s) => norm(s.name) === alias))
    .find(Boolean)
  return related ? LEVEL_WEIGHT[related.level] * 0.6 : 0
}

export function computeMatch(profile: EngineerProfile, challenge: Challenge): MatchResult {
  const techs = challenge.technologies
  const weights = techs.map((t) => ({ tech: t, w: skillWeight(profile, t) }))
  const matched = weights.filter((x) => x.w >= 0.5).map((x) => x.tech)
  const missing = weights.filter((x) => x.w < 0.5).map((x) => x.tech)
  const skills = techs.length ? weights.reduce((s, x) => s + x.w, 0) / techs.length : 0

  const gap = Math.abs(DIFFICULTY_ORDER.indexOf(profile.preferredDifficulty) - DIFFICULTY_ORDER.indexOf(challenge.difficulty))
  const difficulty = DIFFICULTY_FIT[gap]

  const interestIdx = profile.interests.indexOf(challenge.field)
  const interests = profile.specialization === challenge.field || interestIdx === 0 ? 1 : interestIdx > 0 ? 0.85 : 0.3

  const availability = AVAILABILITY_FIT[profile.availability][challenge.category]

  const total = skills * WEIGHTS.skills + difficulty * WEIGHTS.difficulty + interests * WEIGHTS.interests + availability * WEIGHTS.availability
  const score = Math.round(total * 100)

  const suggestions: string[] = missing.map((m) => `Build hands-on experience with ${m}`)
  const mentionsTesting = challenge.evaluationCriteria.some((c) => /test/i.test(c))
  const hasTesting = profile.skills.some((s) => /test|jest|junit|playwright|vitest/i.test(s.name))
  if (mentionsTesting && !hasTesting) suggestions.push('Unit testing')
  if (gap >= 2) suggestions.push(`Try a ${challenge.difficulty} challenge after a few ${profile.preferredDifficulty} ones`)

  const strength = score >= 80 ? 'a strong' : score >= 60 ? 'a reasonable' : 'a partial'
  const explanation =
    `${strength[0].toUpperCase()}${strength.slice(1)} match: you cover ${matched.length} of ${techs.length} required technologies` +
    (interestIdx >= 0 || profile.specialization === challenge.field ? `, the ${challenge.field} field is in your interests` : '') +
    `, and the ${challenge.difficulty} difficulty is ${gap === 0 ? 'right at' : gap === 1 ? 'close to' : 'away from'} your preferred level.`

  return {
    score,
    matched,
    missing,
    suggestions,
    explanation,
    breakdown: [
      { label: 'Skills & technologies', score: Math.round(skills * 100), weight: WEIGHTS.skills },
      { label: 'Difficulty fit', score: Math.round(difficulty * 100), weight: WEIGHTS.difficulty },
      { label: 'Interests', score: Math.round(interests * 100), weight: WEIGHTS.interests },
      { label: 'Availability', score: Math.round(availability * 100), weight: WEIGHTS.availability },
    ],
  }
}

export function rankChallenges(profile: EngineerProfile, challenges: Challenge[]) {
  return challenges
    .map((c) => ({ challenge: c, match: computeMatch(profile, c) }))
    .sort((a, b) => b.match.score - a.match.score)
}
