import type { Ctx } from '../context.js'
import { audit } from '../lib/audit.js'

export type Risk = 'low' | 'medium' | 'high'
export type FlagSubject = 'user' | 'company' | 'evidence' | 'challenge' | 'submission'

export interface FlagInput {
  subjectType: FlagSubject
  subjectId: string
  subjectUserId?: string | null
  rule: string
  risk: Risk
  reason: string
  evidence?: Record<string, unknown>
}

/**
 * Records an explainable risk indicator for human review. Flags never block, suspend or ban anyone on their own.
 * Re-raising the same rule for the same subject updates evidence instead of duplicating; dismissed flags stay dismissed.
 */
export async function raiseFlag(ctx: Ctx, f: FlagInput) {
  const { rows } = await ctx.db.query<{ id: string; inserted: boolean }>(
    `insert into fraud_flags (subject_type, subject_id, subject_user_id, rule, risk, reason, evidence)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (rule, subject_type, subject_id) do update set
       evidence = excluded.evidence, reason = excluded.reason,
       risk = case when fraud_flags.status = 'dismissed' then fraud_flags.risk else excluded.risk end
     returning id, (xmax = 0) as inserted`,
    [f.subjectType, f.subjectId, f.subjectUserId ?? null, f.rule, f.risk, f.reason, JSON.stringify(f.evidence ?? {})],
  )
  if (rows[0]?.inserted) {
    await audit(ctx.db, { action: 'fraud.flag_raised', subjectType: f.subjectType, subjectId: f.subjectId, details: { rule: f.rule, risk: f.risk, flagId: rows[0].id } })
  }
  return rows[0]?.id
}

export const REPEATED_COMPLAINTS_THRESHOLD = 3

export async function checkRepeatedComplaints(ctx: Ctx, targetType: string, targetId: string) {
  const { rows } = await ctx.db.query<{ n: number; reporters: number }>(
    `select count(*)::int as n, count(distinct reporter_user_id)::int as reporters from fraud_reports
     where target_type = $1 and target_id = $2 and status in ('open', 'investigating')`,
    [targetType, targetId],
  )
  const { n, reporters } = rows[0]
  // Count distinct reporters so one user cannot manufacture "repeated" complaints alone.
  if (reporters >= REPEATED_COMPLAINTS_THRESHOLD) {
    const subjectType: FlagSubject = targetType === 'company' ? 'company' : targetType === 'challenge' ? 'challenge' : targetType === 'submission' ? 'submission' : 'user'
    await raiseFlag(ctx, {
      subjectType,
      subjectId: targetId,
      rule: 'repeated-complaints',
      risk: reporters >= 5 ? 'high' : 'medium',
      reason: `${reporters} different users have open reports about this ${targetType}.`,
      evidence: { openReports: n, distinctReporters: reporters },
    })
  }
}

export async function checkSubmissionVelocity(ctx: Ctx, userId: string) {
  const { rows } = await ctx.db.query<{ n: number }>(
    `select (select count(*) from github_contributions where user_id = $1 and checked_at > now() - interval '10 minutes')::int
          + (select count(*) from figma_evidence where user_id = $1 and checked_at > now() - interval '10 minutes')::int as n`,
    [userId],
  )
  if (rows[0].n >= 8) {
    await raiseFlag(ctx, {
      subjectType: 'user',
      subjectId: userId,
      subjectUserId: userId,
      rule: 'rapid-evidence-submissions',
      risk: 'low',
      reason: `${rows[0].n} evidence checks in 10 minutes — possible automated submission pattern.`,
      evidence: { checksIn10Minutes: rows[0].n },
    })
  }
}
