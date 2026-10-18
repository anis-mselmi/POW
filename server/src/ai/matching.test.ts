// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { csrf, FakeEmbedder, FakeText, makeApp } from '../test-utils.js'
import { profileText, scorePairs, type MatchChallenge, type MatchProfile } from './matching.js'
import { explainWithLlm, validateExplanation } from './explain.js'
import { GeminiEmbeddings } from './provider.js'
import { createDb } from '../database/db.js'

const future = new Date(Date.now() + 30 * 86_400_000).toISOString()
const past = new Date(Date.now() - 86_400_000).toISOString()

const backend: MatchProfile = {
  id: 'p1',
  headline: 'Backend engineer',
  specialization: 'Backend',
  skills: [
    { name: 'Java', level: 'expert' },
    { name: 'Spring Boot', level: 'advanced' },
    { name: 'PostgreSQL', level: 'advanced' },
    { name: 'REST APIs', level: 'advanced' },
  ],
  interests: ['Backend'],
  preferredDifficulty: 'advanced',
  availability: 'open-to-work',
  demonstratedSkills: [],
}

const ch = (over: Partial<MatchChallenge>): MatchChallenge => ({
  id: 'c',
  title: 'T',
  summary: '',
  description: '',
  field: 'Backend',
  category: 'hiring',
  difficulty: 'advanced',
  technologies: [],
  requirements: [],
  deadline: future,
  status: 'published',
  ...over,
})

const slowApi = ch({ id: 'slow-api', title: 'Optimize a backend API experiencing slow database queries', technologies: ['Kotlin'] })
const figma = ch({ id: 'figma', title: 'Redesign a Figma dashboard layout', field: 'Product Design', difficulty: 'intermediate', technologies: ['Figma', 'Design Systems'] })
const closed = ch({ id: 'closed', title: 'Tune PostgreSQL indexes for an API', deadline: past })

describe('hybrid AI matching', () => {
  it('recognises relevance even when the challenge does not name the engineer’s technologies', async () => {
    const db = await createDb({ memory: true })
    const { results } = await scorePairs(db, new FakeEmbedder(), [backend], [slowApi, figma])
    const api = results.find((r) => r.challengeId === 'slow-api')!
    const design = results.find((r) => r.challengeId === 'figma')!
    expect(api.score).toBeGreaterThan(design.score)
    expect(api.relevantSkills.map((s) => s.name)).toEqual(expect.arrayContaining(['PostgreSQL']))
    expect(design.relevantSkills).toHaveLength(0)
  })

  it('explains missing skills from the challenge technology list', async () => {
    const db = await createDb({ memory: true })
    const { results } = await scorePairs(db, new FakeEmbedder(), [backend], [figma])
    expect(results[0].missing).toEqual(['Figma', 'Design Systems'])
    expect(results[0].explanation).toMatch(/not on your profile: Figma, Design Systems/i)
  })

  it('applies hard eligibility filters and ranks ineligible challenges last', async () => {
    const { app } = await makeApp()
    const res = await app.inject({ method: 'POST', url: '/api/matching/rank', headers: csrf, payload: { profile: backend, challenges: [closed, figma, slowApi] } })
    expect(res.statusCode).toBe(200)
    const list = res.json().results as { challengeId: string; eligible: boolean; ineligibleReasons: string[] }[]
    expect(list.at(-1)).toMatchObject({ challengeId: 'closed', eligible: false })
    expect(list.at(-1)!.ineligibleReasons).toContain('Application deadline has passed')
    expect(list[0].challengeId).toBe('slow-api')
  })

  it('caches embeddings in pgvector and reuses them', async () => {
    const { clearMemoryCache } = await import('./embeddings.js')
    clearMemoryCache()
    const db = await createDb({ memory: true })
    const e = new FakeEmbedder()
    const first = await scorePairs(db, e, [backend], [slowApi])
    expect(first.stats.generated).toBeGreaterThan(0)
    const textsAfterFirst = e.texts
    clearMemoryCache()
    const second = await scorePairs(db, e, [backend], [slowApi])
    expect(second.stats.generated).toBe(0)
    expect(e.texts).toBe(textsAfterFirst)
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from ai_embeddings')
    expect(rows[0].n).toBe(first.stats.generated)
  })

  it('distinguishes demonstrated from self-declared skills', async () => {
    const db = await createDb({ memory: true })
    const { results } = await scorePairs(db, new FakeEmbedder(), [{ ...backend, demonstratedSkills: ['PostgreSQL'] }], [slowApi])
    const pg = results[0].relevantSkills.find((s) => s.name === 'PostgreSQL')!
    expect(pg.evidence).toBe('demo-record')
    expect(results[0].relevantSkills.filter((s) => s.name !== 'PostgreSQL').every((s) => s.evidence === 'self-declared')).toBe(true)
  })

  it('never embeds name, location, university or biography', () => {
    const text = profileText({ ...backend, ...({ fullName: 'Jane Doe', location: 'Tunis', university: 'X', bio: 'secret' } as object) } as MatchProfile)
    expect(text).not.toMatch(/Jane|Tunis|secret/)
  })

  it('returns 503 when the provider fails, so the client can use the labelled fallback', async () => {
    const e = new FakeEmbedder()
    e.fail = true
    const { app } = await makeApp({ embedder: e })
    const res = await app.inject({ method: 'POST', url: '/api/matching/rank', headers: csrf, payload: { profile: backend, challenges: [slowApi] } })
    expect(res.statusCode).toBe(503)
    expect(res.json().error).toBe('ai_provider_error')
  })

  it('turns provider network failures and timeouts into labelled 503s, not 500s', async () => {
    const flaky = new GeminiEmbeddings('key', 'gemini-embedding-001', 768, (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch)
    const { app } = await makeApp({ embedder: flaky })
    const res = await app.inject({ method: 'POST', url: '/api/matching/rank', headers: csrf, payload: { profile: backend, challenges: [slowApi] } })
    expect(res.statusCode).toBe(503)
    expect(res.json()).toMatchObject({ error: 'ai_provider_error', message: expect.stringMatching(/unreachable/) })
  })

  it('reports AI as unconfigured without an API key', async () => {
    const { app } = await makeApp({ embedder: null })
    const res = await app.inject({ method: 'POST', url: '/api/matching/rank', headers: csrf, payload: { profile: backend, challenges: [slowApi] } })
    expect(res.json().error).toBe('ai_unconfigured')
    expect((await app.inject({ url: '/api/health' })).json().ai.embeddings).toBe(false)
  })

  it('validates request size and shape', async () => {
    const { app } = await makeApp()
    const res = await app.inject({ method: 'POST', url: '/api/matching/rank', headers: csrf, payload: { profile: { ...backend, skills: 'Java' }, challenges: [slowApi] } })
    expect(res.statusCode).toBe(400)
  })
})

describe('LLM explanations cannot invent qualifications', () => {
  it('rejects unlisted technologies, years of experience, certifications and hiring predictions', () => {
    const allowed = ['Java', 'PostgreSQL', 'Kotlin']
    expect(validateExplanation('You know Java and PostgreSQL well.', allowed)).toBeNull()
    expect(validateExplanation('Your Kubernetes experience helps.', allowed)).toMatch(/Kubernetes/)
    expect(validateExplanation('With 5 years of Java you are ready.', allowed)).toMatch(/forbidden/)
    expect(validateExplanation('You are AWS certified.', allowed)).not.toBeNull()
    expect(validateExplanation('You are likely to be hired.', allowed)).not.toBeNull()
  })

  it('falls back to the grounded template when the LLM hallucinates', async () => {
    const db = await createDb({ memory: true })
    const { results } = await scorePairs(db, new FakeEmbedder(), [backend], [slowApi])
    const out = await explainWithLlm(new FakeText(JSON.stringify({ summary: 'Your Kubernetes and Terraform skills fit perfectly.' })), results[0], backend, slowApi)
    expect(out.source).toBe('template')
    expect(out.text).toBe(results[0].explanation)
    expect(out.rejectedReason).toMatch(/Kubernetes/)
  })

  it('accepts a grounded LLM summary', async () => {
    const db = await createDb({ memory: true })
    const { results } = await scorePairs(db, new FakeEmbedder(), [backend], [slowApi])
    const out = await explainWithLlm(new FakeText(JSON.stringify({ summary: 'Your listed PostgreSQL and Java skills relate to this backend problem. Consider learning Kotlin.' })), results[0], backend, slowApi)
    expect(out.source).toBe('llm')
  })
})

describe.skipIf(!process.env.GEMINI_API_KEY)('real Gemini embeddings (opt-in: GEMINI_API_KEY)', () => {
  it('ranks a semantically related backend challenge above an unrelated design one', async () => {
    const db = await createDb({ memory: true })
    const provider = new GeminiEmbeddings(process.env.GEMINI_API_KEY!, 'gemini-embedding-001', 768, fetch)
    const { results } = await scorePairs(db, provider, [backend], [slowApi, figma])
    const api = results.find((r) => r.challengeId === 'slow-api')!
    const design = results.find((r) => r.challengeId === 'figma')!
    expect(api.semanticSimilarity).toBeGreaterThan(design.semanticSimilarity)
    expect(api.score).toBeGreaterThan(design.score)
  }, 30_000)
})
