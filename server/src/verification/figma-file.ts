import type { Ctx } from '../context.js'
import { fetchJson, HttpError } from '../lib/http.js'
import { accessTokenFor, getAccount } from '../integrations/tokens.js'
import { checkSubmissionVelocity, raiseFlag } from '../fraud/service.js'

const FILE_RE = /^https:\/\/(?:www\.)?figma\.com\/(?:file|design|proto|board)\/([A-Za-z0-9]{10,64})(?:[/?#].*)?$/

export function parseFigmaUrl(url: string) {
  const m = url.trim().match(FILE_RE)
  return m ? m[1] : null
}

export type FigmaAuthorship = 'connected-account-saved-versions' | 'unverified-authorship' | 'figma-not-connected' | 'unknown-inaccessible'

export interface FigmaVerification {
  id: string
  url: string
  fileKey: string
  accessible: boolean
  accessNote: string
  fileName: string | null
  lastTouchedAt: string | null
  versionCount: number | null
  contributorVersions: number | null
  authorship: FigmaAuthorship
  checkedAt: string
  statements: string[]
}

interface MetaApi {
  file?: { name: string; last_touched_at?: string; creator?: { id: string } }
  name?: string
}
interface VersionsApi {
  versions?: { id: string; created_at: string; user?: { id: string } }[]
}

export async function verifyFigmaFile(ctx: Ctx, userId: string, input: { url: string; challengeRef?: string; submissionRef?: string }): Promise<FigmaVerification> {
  const key = parseFigmaUrl(input.url)
  if (!key) throw new HttpError(400, 'Not a Figma file URL (expected https://www.figma.com/design/<key>/...)', 'invalid_url')
  const statements = ['Having access to a Figma file does not prove you designed it. Company review remains mandatory.']
  const account = await getAccount(ctx, userId, 'figma')
  const token = account ? await accessTokenFor(ctx, account) : null
  const now = new Date().toISOString()
  let r: Omit<FigmaVerification, 'id'>

  if (!token) {
    r = { url: input.url, fileKey: key, accessible: false, accessNote: 'Connect Figma to let POW read this file’s metadata with your permission.', fileName: null, lastTouchedAt: null, versionCount: null, contributorVersions: null, authorship: 'figma-not-connected', checkedAt: now, statements }
  } else {
    const headers = { Authorization: `Bearer ${token}` }
    const meta = await fetchJson<MetaApi>(ctx.fetch, `https://api.figma.com/v1/files/${key}/meta`, { headers })
    if (!meta.ok) {
      r = {
        url: input.url,
        fileKey: key,
        accessible: false,
        accessNote: meta.status === 403 || meta.status === 404 ? 'Your Figma account cannot open this file (not shared with you, or it does not exist).' : `Figma returned ${meta.status}.`,
        fileName: null,
        lastTouchedAt: null,
        versionCount: null,
        contributorVersions: null,
        authorship: 'unknown-inaccessible',
        checkedAt: now,
        statements,
      }
    } else {
      const versions = await fetchJson<VersionsApi>(ctx.fetch, `https://api.figma.com/v1/files/${key}/versions`, { headers })
      const list = versions.data?.versions ?? []
      const mine = list.filter((v) => v.user?.id === account!.provider_user_id).length
      const creatorIsMe = meta.data?.file?.creator?.id === account!.provider_user_id
      r = {
        url: input.url,
        fileKey: key,
        accessible: true,
        accessNote: 'Metadata read with your Figma authorization.',
        fileName: meta.data?.file?.name ?? meta.data?.name ?? null,
        lastTouchedAt: meta.data?.file?.last_touched_at ?? null,
        versionCount: versions.ok ? list.length : null,
        contributorVersions: versions.ok ? mine : null,
        authorship: mine > 0 || creatorIsMe ? 'connected-account-saved-versions' : 'unverified-authorship',
        checkedAt: now,
        statements: [
          ...statements,
          mine > 0 ? `Your connected account saved ${mine} of the ${list.length} named versions returned by the API. This is partial evidence, not proof of sole authorship.` : 'No saved versions by your connected account were returned by the API — authorship is unverified.',
        ],
      }
    }
  }
  const { rows } = await ctx.db.query<{ id: string }>(
    `insert into figma_evidence (user_id, file_key, challenge_ref, submission_ref, accessible, file_name, last_touched_at, version_count, contributor_versions, authorship)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [userId, key, input.challengeRef ?? null, input.submissionRef ?? null, r.accessible, r.fileName, r.lastTouchedAt, r.versionCount, r.contributorVersions, r.authorship],
  )
  const others = await ctx.db.query<{ n: number }>('select count(distinct user_id)::int as n from figma_evidence where file_key = $1', [key])
  if (others.rows[0].n > 1) {
    await raiseFlag(ctx, { subjectType: 'evidence', subjectId: `figma:${key}`, subjectUserId: userId, rule: 'evidence-claimed-by-multiple-users', risk: 'medium', reason: `The same Figma file was submitted by ${others.rows[0].n} different accounts.`, evidence: { fileKey: key } })
  }
  await checkSubmissionVelocity(ctx, userId)
  return { id: rows[0].id, ...r }
}
