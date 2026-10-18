import type { Challenge, EvidenceCheck } from '@/types'
import { ApiError, isLive } from './api'
import { useLiveSession } from './live-session'
import { evidenceApi } from './verification'

export type EvidenceRunOutcome = { status: 'skipped'; reason: string } | { status: 'done'; checks: EvidenceCheck[] }

/** Runs server-side checks for a submission's PR / Figma links. Never fabricates a result: failures are recorded as errors. */
export async function runEvidenceChecks(challenge: Challenge, input: { prUrl: string; figmaUrl: string }, submissionId: string): Promise<EvidenceRunOutcome> {
  if (!isLive) return { status: 'skipped', reason: 'Demo mode — evidence is not checked.' }
  if (!useLiveSession.getState().user) return { status: 'skipped', reason: 'Sign in to a live account to check evidence with your connected GitHub/Figma accounts.' }
  const checks: EvidenceCheck[] = []
  const now = new Date().toISOString()
  if (input.prUrl) {
    try {
      checks.push({ kind: 'github-pr', result: await evidenceApi.githubPr({ url: input.prUrl, expectedRepoUrl: challenge.referenceRepo, challengeRef: challenge.id, submissionRef: submissionId }) })
    } catch (e) {
      checks.push({ kind: 'error', url: input.prUrl, message: e instanceof ApiError ? e.message : 'GitHub check failed', checkedAt: now })
    }
  }
  if (input.figmaUrl) {
    try {
      checks.push({ kind: 'figma-file', result: await evidenceApi.figmaFile({ url: input.figmaUrl, challengeRef: challenge.id, submissionRef: submissionId }) })
    } catch (e) {
      checks.push({ kind: 'error', url: input.figmaUrl, message: e instanceof ApiError ? e.message : 'Figma check failed', checkedAt: now })
    }
  }
  if (!checks.length) return { status: 'skipped', reason: 'No pull request or Figma link to check.' }
  return { status: 'done', checks }
}
