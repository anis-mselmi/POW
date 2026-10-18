import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Ctx } from '../context.js'
import { badRequest, unavailable } from '../lib/http.js'
import { sha256 } from '../lib/crypto.js'
import { loadSessionUser } from '../auth/sessions.js'
import { ALGORITHM_VERSION, challengeSchema, profileSchema, scorePairs, type MatchResult } from './matching.js'
import { explainWithLlm } from './explain.js'
import { AiProviderError } from './provider.js'

const rankSchema = z.object({ profile: profileSchema, challenges: z.array(challengeSchema).min(1).max(60) })
const candidatesSchema = z.object({ challenge: challengeSchema, profiles: z.array(profileSchema).min(1).max(40) })
const explainSchema = z.object({ profile: profileSchema, challenge: challengeSchema })

const RESULT_TTL_MS = 24 * 3_600_000

async function verifiedSkillsFor(ctx: Ctx, userId: string | undefined, profileId: string) {
  const map = new Map<string, Set<string>>()
  if (!userId) return map
  const { rows } = await ctx.db.query<{ skill: string }>('select distinct lower(skill) as skill from engineer_skill_evidence where user_id = $1', [userId])
  map.set(profileId, new Set(rows.map((r) => r.skill)))
  return map
}

async function cached<T>(ctx: Ctx, key: string, compute: () => Promise<T>): Promise<{ value: T; cached: boolean }> {
  const { rows } = await ctx.db.query<{ payload: T; created_at: string }>('select payload, created_at from matching_results where cache_key = $1', [key])
  if (rows[0] && Date.now() - new Date(rows[0].created_at).getTime() < RESULT_TTL_MS) return { value: rows[0].payload, cached: true }
  const value = await compute()
  await ctx.db.query(
    `insert into matching_results (cache_key, payload) values ($1, $2)
     on conflict (cache_key) do update set payload = excluded.payload, created_at = now()`,
    [key, JSON.stringify(value)],
  )
  return { value, cached: false }
}

function providerOrThrow(ctx: Ctx) {
  if (!ctx.embedder) throw unavailable('AI matching is not configured on this server (GEMINI_API_KEY missing)', 'ai_unconfigured')
  return ctx.embedder
}

function wrapProviderError(e: unknown): never {
  if (e instanceof AiProviderError) throw unavailable(`AI provider error: ${e.message}`, 'ai_provider_error')
  throw e
}

export async function matchingRoutes(app: FastifyInstance, ctx: Ctx) {
  const limit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }

  app.post('/api/matching/rank', limit, async (req) => {
    const parsed = rankSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const provider = providerOrThrow(ctx)
    const user = await loadSessionUser(ctx, req)
    const { profile, challenges } = parsed.data
    const verified = await verifiedSkillsFor(ctx, user?.id, profile.id)
    const key = sha256(JSON.stringify(['rank', ALGORITHM_VERSION, provider.model, profile, challenges, [...(verified.get(profile.id) ?? [])].sort(), new Date().toISOString().slice(0, 10)]))
    try {
      const { value, cached: hit } = await cached(ctx, key, async () => {
        const { results, stats } = await scorePairs(ctx.db, provider, [profile], challenges, { verifiedSkills: verified })
        return { results: rankResults(results), stats }
      })
      return { ...value, cached: hit, model: provider.model, algorithm: ALGORITHM_VERSION }
    } catch (e) {
      wrapProviderError(e)
    }
  })

  app.post('/api/matching/candidates', limit, async (req) => {
    const parsed = candidatesSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const provider = providerOrThrow(ctx)
    const { challenge, profiles } = parsed.data
    const key = sha256(JSON.stringify(['candidates', ALGORITHM_VERSION, provider.model, challenge, profiles, new Date().toISOString().slice(0, 10)]))
    try {
      const { value, cached: hit } = await cached(ctx, key, async () => {
        const { results, stats } = await scorePairs(ctx.db, provider, profiles, [{ ...challenge, status: 'published', deadline: new Date(Date.now() + 86_400_000).toISOString() }])
        return { results: results.sort((a, b) => b.score - a.score), stats }
      })
      return { ...value, cached: hit, model: provider.model, algorithm: ALGORITHM_VERSION }
    } catch (e) {
      wrapProviderError(e)
    }
  })

  app.post('/api/matching/explain', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    const parsed = explainSchema.safeParse(req.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, 'validation')
    const provider = providerOrThrow(ctx)
    const { profile, challenge } = parsed.data
    try {
      const key = sha256(JSON.stringify(['explain', ALGORITHM_VERSION, provider.model, ctx.textModel?.model ?? null, profile, challenge]))
      const { value } = await cached(ctx, key, async () => {
        const { results } = await scorePairs(ctx.db, provider, [profile], [challenge])
        const explanation = await explainWithLlm(ctx.config.AI_LLM_EXPLANATIONS ? ctx.textModel : null, results[0], profile, challenge)
        return { result: results[0], explanation, textModel: explanation.source === 'llm' ? ctx.textModel?.model : null }
      })
      return value
    } catch (e) {
      wrapProviderError(e)
    }
  })
}

export function rankResults(results: MatchResult[]) {
  return [...results].sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score)
}
