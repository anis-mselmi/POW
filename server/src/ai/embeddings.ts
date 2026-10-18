import type { Db } from '../database/db.js'
import { sha256 } from '../lib/crypto.js'
import { AiProviderError, type EmbeddingProvider, type EmbeddingTask } from './provider.js'

const memory = new Map<string, number[]>()
const MEMORY_LIMIT = 5000

export interface EmbeddingStats {
  requested: number
  fromCache: number
  generated: number
}

const keyFor = (p: EmbeddingProvider, task: EmbeddingTask, text: string) => sha256(`${p.name}|${p.model}|${p.dim}|${task}|${text}`)

function remember(key: string, v: number[]) {
  if (memory.size >= MEMORY_LIMIT) memory.delete(memory.keys().next().value!)
  memory.set(key, v)
}

/** Embeds texts with a two-level cache: process memory, then the ai_embeddings (pgvector) table. */
export async function embedCached(db: Db, provider: EmbeddingProvider, texts: string[], task: EmbeddingTask, stats?: EmbeddingStats): Promise<number[][]> {
  if (provider.dim !== 768) throw new AiProviderError('The ai_embeddings table stores vector(768); set AI_EMBEDDING_DIM=768')
  const keys = texts.map((t) => keyFor(provider, task, t))
  const result = new Map<string, number[]>()
  for (const k of keys) {
    const hit = memory.get(k)
    if (hit) result.set(k, hit)
  }
  const needDb = [...new Set(keys.filter((k) => !result.has(k)))]
  if (needDb.length) {
    const { rows } = await db.query<{ content_hash: string; embedding: string }>(
      'select content_hash, embedding::text as embedding from ai_embeddings where content_hash = any($1::text[])',
      [needDb],
    )
    for (const r of rows) {
      const v = JSON.parse(r.embedding) as number[]
      result.set(r.content_hash, v)
      remember(r.content_hash, v)
    }
  }
  const missingKeys = [...new Set(keys.filter((k) => !result.has(k)))]
  if (missingKeys.length) {
    const textByKey = new Map(keys.map((k, i) => [k, texts[i]]))
    const vectors = await provider.embed(missingKeys.map((k) => textByKey.get(k)!), task)
    for (const [i, k] of missingKeys.entries()) {
      result.set(k, vectors[i])
      remember(k, vectors[i])
      await db.query('insert into ai_embeddings (content_hash, model, task, embedding) values ($1, $2, $3, $4) on conflict (content_hash) do nothing', [
        k,
        provider.model,
        task,
        `[${vectors[i].join(',')}]`,
      ])
    }
  }
  if (stats) {
    stats.requested += texts.length
    stats.generated += missingKeys.length
    stats.fromCache += texts.length - keys.filter((k) => missingKeys.includes(k)).length
  }
  return keys.map((k) => result.get(k)!)
}

export function clearMemoryCache() {
  memory.clear()
}

export const cosine = (a: number[], b: number[]) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
