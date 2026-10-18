import type { Config } from './config'
import type { Db } from './database/db'
import type { FetchLike } from './lib/http'
import type { EmbeddingProvider, TextProvider } from './ai/provider'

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
