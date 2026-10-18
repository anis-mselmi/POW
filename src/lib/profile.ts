import type { EngineerProfile } from '@/types'

const CHECKS: { label: string; test: (p: EngineerProfile) => boolean }[] = [
  { label: 'Professional headline', test: (p) => p.headline.trim().length > 10 },
  { label: 'University', test: (p) => !!p.university.trim() },
  { label: 'Biography', test: (p) => p.bio.trim().length > 40 },
  { label: 'Location', test: (p) => !!p.location.trim() },
  { label: 'At least 4 skills', test: (p) => p.skills.length >= 4 },
  { label: 'GitHub or GitLab link', test: (p) => !!(p.links.github || p.links.gitlab) },
  { label: 'LinkedIn or portfolio link', test: (p) => !!(p.links.linkedin || p.links.portfolio || p.links.figma) },
  { label: 'Career interests', test: (p) => p.interests.length > 0 },
]

export function profileCompletion(p: EngineerProfile) {
  const missing = CHECKS.filter((c) => !c.test(p)).map((c) => c.label)
  return { pct: Math.round(((CHECKS.length - missing.length) / CHECKS.length) * 100), missing }
}
