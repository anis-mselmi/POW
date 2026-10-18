import { fetchJson, type FetchLike } from '../lib/http.js'

export type EmbeddingTask = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT' | 'SEMANTIC_SIMILARITY'

export interface EmbeddingProvider {
  readonly name: string
  readonly model: string
  readonly dim: number
  embed(texts: string[], task: EmbeddingTask): Promise<number[][]>
}

export interface TextProvider {
  readonly model: string
  generateJson(prompt: string): Promise<string>
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message)
  }
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta'
const BATCH = 100

/** Network failures and timeouts are provider errors too, so callers fall back with a label instead of a 500. */
function asProviderError(e: unknown): AiProviderError {
  if (e instanceof AiProviderError) return e
  const name = e instanceof Error ? e.name : ''
  return new AiProviderError(name === 'AbortError' ? 'AI provider timed out' : `AI provider unreachable (${e instanceof Error ? e.message : 'network error'})`)
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (raw) {
      const e = asProviderError(raw)
      last = e
      const status = e instanceof AiProviderError ? e.status : undefined
      if (status && status < 500 && status !== 429) break
      await new Promise((r) => setTimeout(r, 400 * 2 ** i))
    }
  }
  throw last
}

export function normalize(v: number[]): number[] {
  const n = Math.hypot(...v)
  return n === 0 ? v : v.map((x) => x / n)
}

export class GeminiEmbeddings implements EmbeddingProvider {
  readonly name = 'gemini'
  constructor(
    private apiKey: string,
    readonly model: string,
    readonly dim: number,
    private fetchImpl: FetchLike,
  ) {}

  async embed(texts: string[], task: EmbeddingTask): Promise<number[][]> {
    const out: number[][] = []
    for (let i = 0; i < texts.length; i += BATCH) {
      const chunk = texts.slice(i, i + BATCH)
      const vectors = await withRetry(async () => {
        const res = await fetchJson<{ embeddings?: { values: number[] }[]; error?: { message: string } }>(
          this.fetchImpl,
          `${GEMINI}/models/${this.model}:batchEmbedContents`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
            body: JSON.stringify({
              requests: chunk.map((text) => ({ model: `models/${this.model}`, content: { parts: [{ text }] }, taskType: task, outputDimensionality: this.dim })),
            }),
            timeoutMs: 20_000,
          },
        )
        if (!res.ok || !res.data?.embeddings) throw new AiProviderError(res.data?.error?.message ?? `Embedding request failed (${res.status})`, res.status)
        return res.data.embeddings.map((e) => normalize(e.values))
      })
      if (vectors.length !== chunk.length || vectors.some((v) => v.length !== this.dim)) throw new AiProviderError('Embedding provider returned an unexpected shape')
      out.push(...vectors)
    }
    return out
  }
}

export class GeminiText implements TextProvider {
  constructor(
    private apiKey: string,
    readonly model: string,
    private fetchImpl: FetchLike,
  ) {}

  async generateJson(prompt: string): Promise<string> {
    return withRetry(async () => {
      const res = await fetchJson<{ candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message: string } }>(
        this.fetchImpl,
        `${GEMINI}/models/${this.model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 400 },
          }),
          timeoutMs: 25_000,
        },
      )
      const text = res.data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
      if (!res.ok || !text) throw new AiProviderError(res.data?.error?.message ?? `Text generation failed (${res.status})`, res.status)
      return text
    }, 2)
  }
}
