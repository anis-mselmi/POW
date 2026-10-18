import { mkdirSync } from 'node:fs'
import { MIGRATIONS } from './migrations'

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>
  exec(sql: string): Promise<void>
  close(): Promise<void>
  readonly kind: 'pglite' | 'postgres'
}

export async function createDb(opts: { databaseUrl?: string; pgliteDir?: string; memory?: boolean }): Promise<Db> {
  let db: Db
  if (opts.databaseUrl) {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({ connectionString: opts.databaseUrl, max: 10 })
    db = {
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
  } else {
    const { PGlite } = await import('@electric-sql/pglite')
    const { vector } = await import('@electric-sql/pglite/vector')
    if (!opts.memory && opts.pgliteDir) mkdirSync(opts.pgliteDir, { recursive: true })
    const lite = await PGlite.create({ dataDir: opts.memory ? undefined : opts.pgliteDir, extensions: { vector } })
    db = {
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
  }
  await migrate(db)
  return db
}

async function migrate(db: Db) {
  await db.exec('create table if not exists schema_migrations (id int primary key, applied_at timestamptz not null default now())')
  const done = new Set((await db.query<{ id: number }>('select id from schema_migrations')).rows.map((r) => r.id))
  for (const [i, sql] of MIGRATIONS.entries()) {
    const id = i + 1
    if (done.has(id)) continue
    await db.exec(`begin; ${sql}; insert into schema_migrations (id) values (${id}); commit;`)
  }
}
