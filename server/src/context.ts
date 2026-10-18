import type { Config } from './config.js'
import type { Db } from './database/db.js'
import type { FetchLike } from './lib/http.js'
import type { EmbeddingProvider, TextProvider } from './ai/provider.js'

export interface DnsLike {
  resolveMx(host: string): Promise<{ exchange: string; priority: number }[]>
  resolve4(host: string): Promise<string[]>
}

export interface Ctx {
  config: Config
  db: Db
  fetch: FetchLike
  dns: DnsLike
  embedder: EmbeddingProvider | null
  textModel: TextProvider | null
}
