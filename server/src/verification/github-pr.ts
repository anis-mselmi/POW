import type { Ctx } from '../context.js'
import { fetchJson, HttpError } from '../lib/http.js'
import { githubHeaders } from '../integrations/providers.js'
import { accessTokenFor, getAccount } from '../integrations/tokens.js'
import { checkSubmissionVelocity, raiseFlag } from '../fraud/service.js'

const PR_RE = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/pull\/(\d{1,7})\/?(?:[?#].*)?$/
const REPO_RE = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/

export function parsePrUrl(url: string) {
  const m = url.trim().match(PR_RE)
  return m ? { owner: m[1], repo: m[2], number: Number(m[3]), fullName: `${m[1]}/${m[2]}` } : null
}

export function parseRepoUrl(url: string) {
  const m = url.trim().match(REPO_RE)
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null
}

export type Authorship = 'opened-by-connected-account' | 'author-mismatch' | 'unverified-no-connected-account' | 'unknown-inaccessible'

export interface PrVerification {
  id: string
  url: string
  repository: string
  number: number
  accessible: boolean
  accessNote: string
  tokenUsed: 'your-github-oauth-token' | 'server-token' | 'unauthenticated'
  author: { login: string; id: string } | null
  connectedAccount: { login: string | null } | null
  authorship: Authorship
  repoMatchesChallenge: boolean | null
  expectedRepository: string | null
  state: string | null
  merged: boolean | null
  mergedAt: string | null
  reviews: { approved: number; changesRequested: number; commented: number } | null
  commits: { total: number; byConnectedAccount: number | null } | null
  title: string | null
  checkedAt: string
  statements: string[]
}

interface PrApi {
  title: string
  state: string
  merged: boolean
  merged_at: string | null
  user: { login: string; id: number }
  base: { repo: { full_name: string; language: string | null; private: boolean } }
}

export async function verifyGithubPr(ctx: Ctx, userId: string, input: { url: string; expectedRepoUrl?: string; challengeRef?: string; submissionRef?: string }): Promise<PrVerification> {
  const pr = parsePrUrl(input.url)
  if (!pr) throw new HttpError(400, 'Not a GitHub pull request URL (expected https://github.com/owner/repo/pull/123)', 'invalid_url')
  const expected = input.expectedRepoUrl ? parseRepoUrl(input.expectedRepoUrl) : null

  const account = await getAccount(ctx, userId, 'github')
  const userToken = account ? await accessTokenFor(ctx, account) : null
  const token = userToken ?? ctx.config.GITHUB_TOKEN ?? undefined
  const tokenUsed: PrVerification['tokenUsed'] = userToken ? 'your-github-oauth-token' : ctx.config.GITHUB_TOKEN ? 'server-token' : 'unauthenticated'
  const base = `https://api.github.com/repos/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/pulls/${pr.number}`

  const res = await fetchJson<PrApi>(ctx.fetch, base, { headers: githubHeaders(token) })
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000
    throw new HttpError(503, `GitHub API rate limit reached. Try again after ${new Date(reset).toLocaleTimeString('en-GB')}.`, 'github_rate_limited')
  }
  const now = new Date().toISOString()
  const statements = [
    'A matching GitHub username alone is not proof of authorship.',
    'A merged pull request does not mean the work meets the company’s requirements — reviewer evaluation remains mandatory.',
  ]

  let result: Omit<PrVerification, 'id'>
  if (!res.ok || !res.data) {
    result = {
      url: input.url,
      repository: pr.fullName,
      number: pr.number,
      accessible: false,
      accessNote:
        res.status === 404
          ? 'Not found with the available credentials: the repository may be private, renamed, or the pull request may not exist.'
          : `GitHub returned ${res.status}.`,
      tokenUsed,
      author: null,
      connectedAccount: account ? { login: account.username } : null,
      authorship: 'unknown-inaccessible',
      repoMatchesChallenge: expected ? pr.fullName.toLowerCase() === expected : null,
      expectedRepository: expected,
      state: null,
      merged: null,
      mergedAt: null,
      reviews: null,
      commits: null,
      title: null,
      checkedAt: now,
      statements,
    }
  } else {
    const d = res.data
    const [reviews, commits] = await Promise.all([
      fetchJson<{ state: string }[]>(ctx.fetch, `${base}/reviews?per_page=100`, { headers: githubHeaders(token) }),
      fetchJson<{ author: { id: number } | null }[]>(ctx.fetch, `${base}/commits?per_page=100`, { headers: githubHeaders(token) }),
    ])
    const connectedId = account?.status === 'connected' ? account.provider_user_id : null
    const authorship: Authorship = !connectedId ? 'unverified-no-connected-account' : String(d.user.id) === connectedId ? 'opened-by-connected-account' : 'author-mismatch'
    const commitList = commits.data ?? []
    result = {
      url: input.url,
      repository: d.base.repo.full_name,
      number: pr.number,
      accessible: true,
      accessNote: d.base.repo.private ? 'Private repository, readable with your authorization. Metadata is shown only to you and admins.' : 'Public repository.',
      tokenUsed,
      author: { login: d.user.login, id: String(d.user.id) },
      connectedAccount: account ? { login: account.username } : null,
      authorship,
      repoMatchesChallenge: expected ? d.base.repo.full_name.toLowerCase() === expected : null,
      expectedRepository: expected,
      state: d.state,
      merged: d.merged,
      mergedAt: d.merged_at,
      reviews: reviews.ok
        ? {
            approved: (reviews.data ?? []).filter((r) => r.state === 'APPROVED').length,
            changesRequested: (reviews.data ?? []).filter((r) => r.state === 'CHANGES_REQUESTED').length,
            commented: (reviews.data ?? []).filter((r) => r.state === 'COMMENTED').length,
          }
        : null,
      commits: commits.ok ? { total: commitList.length, byConnectedAccount: connectedId ? commitList.filter((c) => String(c.author?.id ?? '') === connectedId).length : null } : null,
      title: d.title,
      checkedAt: now,
      statements,
    }
    if (authorship === 'opened-by-connected-account' && d.merged && d.base.repo.language) {
      await ctx.db.query(`insert into engineer_skill_evidence (user_id, skill, source, evidence_ref) values ($1, $2, 'verified-pull-request', $3) on conflict do nothing`, [
        userId,
        d.base.repo.language,
        input.url,
      ])
    }
  }

  const { rows } = await ctx.db.query<{ id: string }>(
    `insert into github_contributions (user_id, pr_url, repo_full_name, pr_number, challenge_ref, submission_ref, accessible, author_login, author_id,
       state, merged, merged_at, review_summary, commit_stats, repo_matches_challenge, authorship)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
    [
      userId, input.url, result.repository, pr.number, input.challengeRef ?? null, input.submissionRef ?? null, result.accessible,
      result.author?.login ?? null, result.author?.id ?? null, result.state, result.merged, result.mergedAt,
      result.reviews ? JSON.stringify(result.reviews) : null, result.commits ? JSON.stringify(result.commits) : null, result.repoMatchesChallenge, result.authorship,
    ],
  )
  await applyEvidenceRules(ctx, userId, input, result)
  return { id: rows[0].id, ...result }
}

async function applyEvidenceRules(ctx: Ctx, userId: string, input: { url: string; challengeRef?: string }, r: Omit<PrVerification, 'id'>) {
  if (r.authorship === 'author-mismatch') {
    await raiseFlag(ctx, {
      subjectType: 'evidence',
      subjectId: input.url.toLowerCase(),
      subjectUserId: userId,
      rule: 'claimed-pr-not-by-connected-account',
      risk: 'medium',
      reason: `Pull request was opened by @${r.author?.login}, not by the submitter's connected GitHub account (@${r.connectedAccount?.login}). Could be a co-authored or team PR — needs review.`,
      evidence: { prAuthor: r.author?.login ?? '', connected: r.connectedAccount?.login ?? '' },
    })
  }
  const prior = await ctx.db.query<{ user_id: string; challenge_ref: string | null }>(
    'select distinct user_id, challenge_ref from github_contributions where lower(pr_url) = lower($1)',
    [input.url],
  )
  const users = new Set(prior.rows.map((x) => x.user_id))
  const challenges = new Set(prior.rows.map((x) => x.challenge_ref).filter(Boolean))
  if (users.size > 1) {
    await raiseFlag(ctx, {
      subjectType: 'evidence',
      subjectId: input.url.toLowerCase(),
      subjectUserId: userId,
      rule: 'evidence-claimed-by-multiple-users',
      risk: 'high',
      reason: `The same pull request was submitted as evidence by ${users.size} different accounts.`,
      evidence: { accounts: users.size },
    })
  } else if (challenges.size > 1) {
    await raiseFlag(ctx, {
      subjectType: 'evidence',
      subjectId: input.url.toLowerCase(),
      subjectUserId: userId,
      rule: 'evidence-reused-across-challenges',
      risk: 'medium',
      reason: `The same pull request was submitted for ${challenges.size} different challenges.`,
      evidence: { challenges: [...challenges].join(', ') },
    })
  }
  if (!r.accessible) {
    const { rows } = await ctx.db.query<{ n: number }>(
      "select count(*)::int as n from github_contributions where user_id = $1 and not accessible and checked_at > now() - interval '24 hours'",
      [userId],
    )
    if (rows[0].n >= 3) {
      await raiseFlag(ctx, {
        subjectType: 'user',
        subjectId: userId,
        subjectUserId: userId,
        rule: 'repeated-inaccessible-evidence',
        risk: 'low',
        reason: `${rows[0].n} submitted pull requests could not be accessed in the last 24 hours.`,
        evidence: { count: rows[0].n },
      })
    }
  }
  await checkSubmissionVelocity(ctx, userId)
}
