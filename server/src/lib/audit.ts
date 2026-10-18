import type { Db } from '../database/db.js'

const SECRET_KEYS = /token|secret|password|code_verifier|authorization|cookie/i

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : scrub(v)]))
  }
  return value
}

export async function audit(
  db: Db,
  entry: { actorUserId?: string | null; action: string; subjectType?: string; subjectId?: string; details?: Record<string, unknown> },
) {
  await db.query('insert into audit_logs (actor_user_id, action, subject_type, subject_id, details) values ($1, $2, $3, $4, $5)', [
    entry.actorUserId ?? null,
    entry.action,
    entry.subjectType ?? null,
    entry.subjectId ?? null,
    JSON.stringify(scrub(entry.details ?? {})),
  ])
}
