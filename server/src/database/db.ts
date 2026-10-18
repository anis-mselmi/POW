import { mkdirSync } from 'node:fs'
import { MIGRATIONS } from './migrations.js'

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>
  exec(sql: string): Promise<void>
  close(): Promise<void>
  readonly kind: 'pglite' | 'postgres'
}

export async function createDb(opts: { databaseUrl?: string; pgliteDir?: string; memory?: boolean; serverless?: boolean }): Promise<Db> {
  if (opts.databaseUrl) {
    const { default: pg } = await import('pg')
    // Serverless instances each hold their own pool; keep it small and prefer the provider's pooled connection string.
    const pool = new pg.Pool({ connectionString: opts.databaseUrl, max: opts.serverless ? 3 : 10, idleTimeoutMillis: 10_000 })
    const client = await pool.connect()
    try {
      // Session-level advisory lock: concurrent cold starts run migrations one at a time on this single connection.
      await client.query('select pg_advisory_lock(727274)')
      await migrate({ query: (sql, params) => client.query(sql, params as unknown[]).then((r) => ({ rows: r.rows })), exec: async (sql) => void (await client.query(sql)) })
    } finally {
      await client.query('select pg_advisory_unlock(727274)').catch(() => undefined)
      client.release()
    }
    return {
      kind: 'postgres',
      query: async (sql, params) => {
        const r = await pool.query(sql, params as unknown[])
        return { rows: r.rows }
      },
      exec: async (sql) => {
        await pool.query(sql)
      },
      close: () => pool.end(),
    }
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const { vector } = await import('@electric-sql/pglite/vector')
  if (!opts.memory && opts.pgliteDir) mkdirSync(opts.pgliteDir, { recursive: true })
  const lite = await PGlite.create({ dataDir: opts.memory ? undefined : opts.pgliteDir, extensions: { vector } })
  const db: Db = {
    kind: 'pglite',
    query: async (sql, params) => {
      const r = await lite.query(sql, params as unknown[])
      return { rows: r.rows as never[] }
    },
    exec: async (sql) => {
      await lite.exec(sql)
    },
    close: () => lite.close(),
  }
  await migrate(db)
  return db
}

type Migrator = Pick<Db, 'query' | 'exec'>

async function migrate(db: Migrator) {
  await db.exec('create table if not exists schema_migrations (id int primary key, applied_at timestamptz not null default now())')
  const done = new Set((await db.query<{ id: number }>('select id from schema_migrations')).rows.map((r) => r.id))
  for (const [i, sql] of MIGRATIONS.entries()) {
    const id = i + 1
    if (done.has(id)) continue
    await db.exec(`begin; ${sql}; insert into schema_migrations (id) values (${id}); commit;`)
  }
}
