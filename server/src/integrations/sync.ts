import type { Ctx } from '../context.js'
import { fetchJson } from '../lib/http.js'
import { githubHeaders } from './providers.js'

interface Repo {
  full_name: string
  html_url: string
  language: string | null
  stargazers_count: number
  fork: boolean
  pushed_at: string
  private: boolean
}

interface SearchIssue {
  title: string
  html_url: string
  state: string
  created_at: string
  repository_url: string
  pull_request?: { merged_at: string | null }
}

interface SearchCommit {
  sha: string
  html_url: string
  repository: { full_name: string }
  commit: { message: string; author: { date: string } }
}

/** Imports public contribution evidence for a connected GitHub account. Only data the token is allowed to read is fetched. */
export async function syncGithub(ctx: Ctx, userId: string, login: string, token: string) {
  const h = githubHeaders(token)
  const repos = await fetchJson<Repo[]>(ctx.fetch, 'https://api.github.com/user/repos?visibility=public&affiliation=owner&sort=pushed&per_page=30', { headers: h })
  if (repos.status === 401) throw Object.assign(new Error('GitHub token rejected'), { revoked: true })
  const q = encodeURIComponent(`type:pr author:${login}`)
  const prs = await fetchJson<{ items: SearchIssue[] }>(ctx.fetch, `https://api.github.com/search/issues?q=${q}&sort=updated&order=desc&per_page=15`, { headers: h })
  const commits = await fetchJson<{ items: SearchCommit[] }>(ctx.fetch, `https://api.github.com/search/commits?q=${encodeURIComponent(`author:${login}`)}&sort=author-date&order=desc&per_page=10`, { headers: h })

  const ownRepos = (repos.data ?? []).filter((r) => !r.fork && !r.private)
  const languageCounts = new Map<string, number>()
  for (const r of ownRepos) if (r.language) languageCounts.set(r.language, (languageCounts.get(r.language) ?? 0) + 1)
  const topLanguages = [...languageCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([language, repositories]) => ({ language, repositories }))

  for (const r of ownRepos) {
    if (!r.language) continue
    await ctx.db.query(
      `insert into engineer_skill_evidence (user_id, skill, source, evidence_ref) values ($1, $2, 'github-repository-language', $3)
       on conflict do nothing`,
      [userId, r.language, r.html_url],
    )
  }

  const metadata = {
    repositories: ownRepos.slice(0, 8).map((r) => ({ name: r.full_name, url: r.html_url, language: r.language, stars: r.stargazers_count, pushedAt: r.pushed_at })),
    topLanguages,
    pullRequests: (prs.data?.items ?? []).map((p) => ({
      title: p.title,
      url: p.html_url,
      repository: p.repository_url.replace('https://api.github.com/repos/', ''),
      state: p.pull_request?.merged_at ? 'merged' : p.state,
      createdAt: p.created_at,
    })),
    commits: (commits.data?.items ?? []).map((c) => ({ sha: c.sha.slice(0, 7), url: c.html_url, repository: c.repository.full_name, message: c.commit.message.split('\n')[0].slice(0, 120), date: c.commit.author.date })),
    rateLimitRemaining: Number(commits.headers.get('x-ratelimit-remaining') ?? repos.headers.get('x-ratelimit-remaining') ?? NaN) || null,
    note: 'Imported from the GitHub REST API using your OAuth token. Public data only with the default read:user scope.',
  }
  await ctx.db.query('update connected_accounts set metadata = metadata || $2::jsonb, last_synced_at = now() where user_id = $1 and provider = $3', [userId, JSON.stringify(metadata), 'github'])
  return metadata
}
