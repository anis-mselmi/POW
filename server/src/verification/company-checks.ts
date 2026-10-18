import { getDomain, parse } from 'tldts'
import type { Ctx } from '../context.js'
import { DISPOSABLE_DOMAINS, FREE_MAIL_DOMAINS } from './domains.js'

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'not-performed'
export interface Check {
  key: string
  label: string
  status: CheckStatus
  detail: string
}

export interface CompanyRow {
  id: string
  owner_user_id: string
  legal_name: string
  normalized_name: string
  country: string
  registration_number: string | null
  website: string
  website_domain: string
  email_domain: string
  address: string
  representative_name: string
  representative_role: string
  status: string
}

export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(sarl|sa|suarl|sas|sasu|gmbh|ltd|llc|inc|corp|plc|bv|srl|co)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function websiteDomain(website: string): string | null {
  try {
    const u = new URL(website)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    const p = parse(u.hostname)
    if (p.isIp || !p.domain || !p.isIcann) return null
    return p.domain
  } catch {
    return null
  }
}

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[a.length][b.length]
}

export const nameSimilarity = (a: string, b: string) => (a.length || b.length ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 0)

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
}

/** Automated checks. They gather evidence for an administrator; none of them verifies a company by itself. */
export async function runCompanyChecks(ctx: Ctx, company: CompanyRow, ownerEmail: string, evidenceCount: number): Promise<Check[]> {
  const checks: Check[] = []
  const site = websiteDomain(company.website)
  checks.push(
    site
      ? { key: 'website_format', label: 'Official website', status: company.website.startsWith('https://') ? 'pass' : 'warn', detail: company.website.startsWith('https://') ? `Registrable domain ${site}` : 'Website does not use HTTPS' }
      : { key: 'website_format', label: 'Official website', status: 'fail', detail: 'Website is not a valid public domain' },
  )
  const emailDomain = company.email_domain.toLowerCase()
  const emailRegistrable = getDomain(emailDomain) ?? emailDomain
  checks.push({
    key: 'domain_consistency',
    label: 'Website ↔ email domain',
    status: site && emailRegistrable === site ? 'pass' : 'fail',
    detail: site && emailRegistrable === site ? `Company email domain matches ${site}` : `Email domain ${emailDomain} does not match website domain ${site ?? '(invalid)'}`,
  })
  const accountDomain = ownerEmail.split('@')[1]?.toLowerCase() ?? ''
  checks.push({
    key: 'representative_email',
    label: 'Representative uses company email',
    status: (getDomain(accountDomain) ?? accountDomain) === emailRegistrable ? 'pass' : 'warn',
    detail: `Account email domain is ${accountDomain}`,
  })
  if (DISPOSABLE_DOMAINS.has(emailRegistrable) || DISPOSABLE_DOMAINS.has(accountDomain)) {
    checks.push({ key: 'email_reputation', label: 'Email domain reputation', status: 'fail', detail: 'Disposable / temporary email domain' })
  } else if (FREE_MAIL_DOMAINS.has(emailRegistrable)) {
    checks.push({ key: 'email_reputation', label: 'Email domain reputation', status: 'fail', detail: 'Free webmail provider declared as company domain' })
  } else {
    checks.push({ key: 'email_reputation', label: 'Email domain reputation', status: 'pass', detail: 'Not a known disposable or free-mail domain' })
  }
  try {
    const mx = await withTimeout(ctx.dns.resolveMx(emailDomain), 4000)
    checks.push({ key: 'email_mx', label: 'Email domain accepts mail (MX)', status: mx.length ? 'pass' : 'fail', detail: mx.length ? `${mx.length} MX record(s), e.g. ${mx[0].exchange}` : 'No MX records' })
  } catch (e) {
    checks.push({ key: 'email_mx', label: 'Email domain accepts mail (MX)', status: 'fail', detail: `DNS lookup failed (${e instanceof Error ? e.message : 'error'})` })
  }
  if (site) {
    try {
      const a = await withTimeout(ctx.dns.resolve4(new URL(company.website).hostname), 4000)
      checks.push({ key: 'website_dns', label: 'Website resolves in DNS', status: a.length ? 'pass' : 'fail', detail: a.length ? `${a.length} A record(s)` : 'No A records' })
    } catch {
      checks.push({ key: 'website_dns', label: 'Website resolves in DNS', status: 'fail', detail: 'Website hostname does not resolve' })
    }
  }
  const dupes = await ctx.db.query<{ id: string; legal_name: string; reason: string }>(
    `select id, legal_name, case
        when registration_number is not null and lower(registration_number) = lower($3) and country = $4 then 'same registration number'
        when website_domain = $5 then 'same website domain'
        else 'same name and country' end as reason
     from companies where id <> $1 and (
       (normalized_name = $2 and country = $4) or (website_domain = $5) or
       ($3::text is not null and registration_number is not null and lower(registration_number) = lower($3) and country = $4))`,
    [company.id, company.normalized_name, company.registration_number, company.country, company.website_domain],
  )
  checks.push(
    dupes.rows.length
      ? { key: 'duplicates', label: 'Duplicate registrations', status: 'fail', detail: dupes.rows.map((d) => `${d.legal_name} (${d.reason})`).join('; ') }
      : { key: 'duplicates', label: 'Duplicate registrations', status: 'pass', detail: 'No other company with the same name, registration number or domain' },
  )
  const verified = await ctx.db.query<{ legal_name: string; normalized_name: string; website_domain: string }>(
    "select legal_name, normalized_name, website_domain from companies where status = 'VERIFIED' and id <> $1",
    [company.id],
  )
  const lookalike = verified.rows.find((v) => v.website_domain !== company.website_domain && nameSimilarity(v.normalized_name, company.normalized_name) >= 0.85)
  checks.push(
    lookalike
      ? { key: 'impersonation', label: 'Impersonation indicators', status: 'fail', detail: `Name closely resembles verified company “${lookalike.legal_name}” with a different domain` }
      : { key: 'impersonation', label: 'Impersonation indicators', status: 'pass', detail: 'No look-alike of a verified company found' },
  )
  checks.push({ key: 'documents', label: 'Supporting documents', status: evidenceCount > 0 ? 'pass' : 'fail', detail: `${evidenceCount} document(s) uploaded` })
  checks.push({
    key: 'business_registry',
    label: 'Official business registry',
    status: 'not-performed',
    detail: `No authoritative registry API adapter is configured for ${company.country}. The registration number must be checked manually by an administrator.`,
  })
  return checks
}
