import { useEffect, useMemo, useState } from 'react'
import { computeMatch } from '@/lib/matching'
import type { Challenge, ChallengeSubmission, EngineerProfile } from '@/types'
import { api, ApiError, isLive } from './api'

export type MatchSource = 'ai' | 'rules'

export interface UnifiedMatch {
  challengeId: string
  subjectId: string
  score: number
  source: MatchSource
  eligible: boolean
  ineligibleReasons: string[]
  matched: string[]
  missing: string[]
  suggestions: string[]
  explanation: string
  breakdown: { label: string; score: number; weight: number }[]
  relevantSkills?: { name: string; similarity: number; strength: 'strong' | 'related'; evidence: 'verified' | 'demo-record' | 'self-declared' }[]
  semanticSimilarity?: number
  model?: string
}

interface ServerMatch {
  challengeId: string
  subjectId: string
  eligible: boolean
  ineligibleReasons: string[]
  score: number
  model: string
  semanticSimilarity: number
  components: { label: string; value: number; weight: number }[]
  relevantSkills: NonNullable<UnifiedMatch['relevantSkills']>
  directMatches: string[]
  missing: string[]
  explanation: string
}

export interface MatchSet {
  matches: Map<string, UnifiedMatch>
  source: MatchSource
  /** Why the rule-based fallback is used, when it is. */
  fallbackReason?: string
  model?: string
}

export function demonstratedSkills(engineerId: string, submissions: ChallengeSubmission[], challenges: Challenge[]) {
  const ids = new Set(submissions.filter((s) => s.engineerId === engineerId && s.status === 'accepted').map((s) => s.challengeId))
  return [...new Set(challenges.filter((c) => ids.has(c.id)).flatMap((c) => c.technologies))]
}

function profilePayload(e: EngineerProfile, demonstrated: string[]) {
  return {
    id: e.id,
    headline: e.headline.slice(0, 160),
    specialization: e.specialization,
    skills: e.skills.slice(0, 30),
    interests: e.interests,
    preferredDifficulty: e.preferredDifficulty,
    availability: e.availability,
    demonstratedSkills: demonstrated.filter((d) => e.skills.some((s) => s.name.toLowerCase() === d.toLowerCase())),
  }
}

export function challengePayload(c: Challenge) {
  return {
    id: c.id,
    title: c.title,
    summary: c.summary,
    description: c.description,
    field: c.field,
    category: c.category,
    difficulty: c.difficulty,
    technologies: c.technologies,
    requirements: c.requirements,
    deadline: c.deadline,
    status: c.status,
  }
}

function fromServer(m: ServerMatch): UnifiedMatch {
  return {
    challengeId: m.challengeId,
    subjectId: m.subjectId,
    score: m.score,
    source: 'ai',
    eligible: m.eligible,
    ineligibleReasons: m.ineligibleReasons,
    matched: [...new Set([...m.relevantSkills.map((s) => s.name), ...m.directMatches])],
    missing: m.missing,
    suggestions: m.missing.slice(0, 3).map((x) => `Build hands-on experience with ${x}`),
    explanation: m.explanation,
    breakdown: m.components.map((c) => ({ label: c.label, score: Math.round(c.value * 100), weight: c.weight })),
    relevantSkills: m.relevantSkills,
    semanticSimilarity: m.semanticSimilarity,
    model: m.model,
  }
}

export function rulesMatch(e: EngineerProfile, c: Challenge): UnifiedMatch {
  const r = computeMatch(e, c)
  const open = c.status === 'published' && new Date(c.deadline).getTime() > Date.now()
  return {
    challengeId: c.id,
    subjectId: e.id,
    score: r.score,
    source: 'rules',
    eligible: open,
    ineligibleReasons: open ? [] : ['Challenge is closed or unpublished'],
    matched: r.matched,
    missing: r.missing,
    suggestions: r.suggestions,
    explanation: r.explanation,
    breakdown: r.breakdown,
  }
}

const cache = new Map<string, Promise<MatchSet>>()

function rulesSet(e: EngineerProfile, challenges: Challenge[], reason?: string): MatchSet {
  return { matches: new Map(challenges.map((c) => [c.id, rulesMatch(e, c)])), source: 'rules', fallbackReason: reason }
}

export function fetchMatches(e: EngineerProfile, challenges: Challenge[], demonstrated: string[]): Promise<MatchSet> {
  if (!isLive || challenges.length === 0) return Promise.resolve(rulesSet(e, challenges, isLive ? undefined : 'Demo mode'))
  const body = { profile: profilePayload(e, demonstrated), challenges: challenges.slice(0, 60).map(challengePayload) }
  const key = JSON.stringify(body)
  const hit = cache.get(key)
  if (hit) return hit
  const p = api<{ results: ServerMatch[]; model: string }>('/api/matching/rank', { body })
    .then((r): MatchSet => ({ matches: new Map(r.results.map((m) => [m.challengeId, fromServer(m)])), source: 'ai', model: r.model }))
    .catch((err: unknown) => {
      cache.delete(key)
      return rulesSet(e, challenges, err instanceof ApiError ? err.message : 'AI matching failed')
    })
  cache.set(key, p)
  return p
}

/** AI matches in live mode (explicit, labelled fallback to rules on failure); rule-based matches in demo mode. */
export function useMatches(engineer: EngineerProfile | undefined, challenges: Challenge[], demonstrated: string[]) {
  const [state, setState] = useState<{ key: string; set: MatchSet } | null>(null)
  const key = useMemo(() => (engineer ? JSON.stringify([engineer, challenges.map((c) => [c.id, c.updatedAt, c.status]), demonstrated]) : ''), [engineer, challenges, demonstrated])
  useEffect(() => {
    if (!engineer) return
    let alive = true
    fetchMatches(engineer, challenges, demonstrated).then((set) => alive && setState({ key, set }))
    return () => {
      alive = false
    }
  }, [key, engineer, challenges, demonstrated])
  if (!engineer) return { loading: false, set: null }
  if (!isLive) return { loading: false, set: rulesSet(engineer, challenges, 'Demo mode') }
  return { loading: state?.key !== key, set: state?.key === key ? state.set : null }
}

export interface Explanation {
  result: ServerMatch
  explanation: { text: string; source: 'llm' | 'template'; rejectedReason?: string }
  textModel: string | null
}

export function useMatchExplanation(engineer: EngineerProfile | undefined, challenge: Challenge | undefined, demonstrated: string[]) {
  const [state, setState] = useState<{ key: string; data?: { match: UnifiedMatch; text: string; textSource: 'llm' | 'template'; textModel: string | null }; error?: string } | null>(null)
  const key = engineer && challenge ? JSON.stringify([engineer, challengePayload(challenge), demonstrated]) : ''
  useEffect(() => {
    if (!isLive || !engineer || !challenge) return
    let alive = true
    api<Explanation>('/api/matching/explain', { body: { profile: profilePayload(engineer, demonstrated), challenge: challengePayload(challenge) } })
      .then((r) => alive && setState({ key, data: { match: fromServer(r.result), text: r.explanation.text, textSource: r.explanation.source, textModel: r.textModel } }))
      .catch((e: unknown) => alive && setState({ key, error: e instanceof Error ? e.message : 'AI matching failed' }))
    return () => {
      alive = false
    }
  }, [key, engineer, challenge, demonstrated])
  if (!engineer || !challenge) return { loading: false, data: undefined, fallback: undefined, error: undefined }
  if (!isLive) return { loading: false, data: undefined, fallback: rulesMatch(engineer, challenge), error: 'Demo mode' }
  const current = state?.key === key ? state : null
  return { loading: !current, data: current?.data, fallback: current?.error ? rulesMatch(engineer, challenge) : undefined, error: current?.error }
}

export function useCandidateRanking(challenge: Challenge | undefined, engineers: EngineerProfile[], demonstratedFor: (id: string) => string[]) {
  const [state, setState] = useState<{ key: string; list: UnifiedMatch[]; source: MatchSource; reason?: string } | null>(null)
  const key = challenge ? JSON.stringify([challengePayload(challenge), engineers.map((e) => [e.id, e.skills])]) : ''
  useEffect(() => {
    if (!challenge) return
    let alive = true
    const fallback = (reason: string) => ({ key, list: engineers.map((e) => rulesMatch(e, challenge)).sort((a, b) => b.score - a.score), source: 'rules' as const, reason })
    if (!isLive) {
      queueMicrotask(() => alive && setState(fallback('Demo mode')))
    } else {
      api<{ results: ServerMatch[] }>('/api/matching/candidates', { body: { challenge: challengePayload(challenge), profiles: engineers.slice(0, 40).map((e) => profilePayload(e, demonstratedFor(e.id))) } })
        .then((r) => alive && setState({ key, list: r.results.map(fromServer), source: 'ai' }))
        .catch((e: unknown) => alive && setState(fallback(e instanceof Error ? e.message : 'AI unavailable')))
    }
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state?.key === key ? state : null
}
