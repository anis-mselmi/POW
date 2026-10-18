import { z } from 'zod'
import type { IntegrationProvider } from '@/types'

export function isValidUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

const hostIs = (value: string, hosts: string[]) => {
  try {
    const h = new URL(value).hostname.replace(/^www\./, '')
    return hosts.includes(h)
  } catch {
    return false
  }
}

export const isGithubPrUrl = (v: string) => isValidUrl(v) && hostIs(v, ['github.com']) && /^\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?/.test(new URL(v).pathname)
export const isGithubRepoUrl = (v: string) => isValidUrl(v) && hostIs(v, ['github.com']) && /^\/[\w.-]+\/[\w.-]+\/?$/.test(new URL(v).pathname)
export const isRepoUrl = (v: string) => isValidUrl(v) && hostIs(v, ['github.com', 'gitlab.com', 'bitbucket.org'])
export const isFigmaUrl = (v: string) => isValidUrl(v) && hostIs(v, ['figma.com'])

const PROVIDER_PATTERNS: Record<IntegrationProvider, { hosts: string[]; path: RegExp; example: string }> = {
  github: { hosts: ['github.com'], path: /^\/[\w.-]+\/?$/, example: 'https://github.com/your-username' },
  gitlab: { hosts: ['gitlab.com'], path: /^\/[\w.-]+\/?$/, example: 'https://gitlab.com/your-username' },
  figma: { hosts: ['figma.com'], path: /^\/(@[\w.-]+|file\/.+|design\/.+)\/?$/, example: 'https://www.figma.com/@your-handle' },
  linkedin: { hosts: ['linkedin.com'], path: /^\/in\/[\w-]+\/?$/, example: 'https://www.linkedin.com/in/your-name' },
}

export function providerExample(p: IntegrationProvider) {
  return PROVIDER_PATTERNS[p].example
}

export function isProviderUrl(provider: IntegrationProvider, value: string): boolean {
  if (!isValidUrl(value)) return false
  const cfg = PROVIDER_PATTERNS[provider]
  return hostIs(value, cfg.hosts) && cfg.path.test(new URL(value).pathname)
}

const optionalUrl = (check: (v: string) => boolean, message: string) =>
  z.string().trim().refine((v) => v === '' || check(v), { message })

export const submissionSchema = z
  .object({
    prUrl: optionalUrl(isGithubPrUrl, 'Enter a GitHub pull request URL, e.g. https://github.com/org/repo/pull/12'),
    repoUrl: optionalUrl(isRepoUrl, 'Enter a GitHub, GitLab or Bitbucket repository URL'),
    figmaUrl: optionalUrl(isFigmaUrl, 'Enter a figma.com URL'),
    explanation: z.string().trim().min(40, 'Explain your approach in at least 40 characters').max(4000),
    supportingLinks: z.string().refine(
      (v) => v.split('\n').map((s) => s.trim()).filter(Boolean).every(isValidUrl),
      { message: 'Each supporting link must be a valid URL (one per line)' },
    ),
  })
  .refine((v) => v.prUrl || v.repoUrl || v.figmaUrl, {
    message: 'Provide at least one evidence link (pull request, repository or Figma file)',
    path: ['prUrl'],
  })

export type SubmissionFormValues = z.infer<typeof submissionSchema>

export const profileLinkSchema = (check: (v: string) => boolean, message: string) => optionalUrl(check, message)
