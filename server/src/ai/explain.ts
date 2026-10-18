import type { TextProvider } from './provider.js'
import type { MatchChallenge, MatchProfile, MatchResult } from './matching.js'

/** Technology vocabulary used to detect qualifications the model was not given. */
export const KNOWN_TECH = [
  'Java', 'Spring Boot', 'Spring', 'Kotlin', 'Python', 'Django', 'FastAPI', 'Flask', 'React', 'Angular', 'Vue', 'Svelte', 'Next.js',
  'TypeScript', 'JavaScript', 'Node.js', 'Go', 'Golang', 'Rust', 'C++', 'C#', '.NET', 'PHP', 'Laravel', 'Ruby', 'Rails', 'Swift',
  'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Kafka', 'Elasticsearch', 'GraphQL', 'Docker', 'Kubernetes', 'Terraform', 'AWS',
  'Azure', 'GCP', 'Linux', 'Nginx', 'Git', 'PyTorch', 'TensorFlow', 'ONNX', 'scikit-learn', 'Pandas', 'Machine Learning', 'Figma',
  'Playwright', 'Cypress', 'Selenium', 'JUnit', 'Jest', 'Vitest', 'OpenAPI', 'WebSockets', 'Tailwind', 'Flutter', 'Android', 'iOS',
]

const FORBIDDEN = [
  /\b\d+\s*\+?\s*years?\b/i,
  /\bcertif(ied|ication)\b/i,
  /\b(guarantee|will be hired|likely to be hired|chance of (being )?hired|probability|odds)\b/i,
  /\b(gender|age|nationality|ethnic|religio|disab|married|pregnan)/i,
  /\d{1,3}\s?%/,
]

export interface ExplanationResult {
  text: string
  source: 'llm' | 'template'
  rejectedReason?: string
}

export function validateExplanation(text: string, allowedTerms: string[]): string | null {
  if (!text || text.length > 600) return 'empty or too long'
  for (const re of FORBIDDEN) if (re.test(text)) return `forbidden claim pattern ${re}`
  const allowed = new Set(allowedTerms.map((t) => t.toLowerCase()))
  for (const tech of KNOWN_TECH) {
    const re = new RegExp(`(^|[^A-Za-z0-9+#.])${tech.replace(/[.+#]/g, (m) => `\\${m}`)}($|[^A-Za-z0-9+#])`, 'i')
    if (re.test(text) && !allowed.has(tech.toLowerCase())) {
      const coveredByAllowed = [...allowed].some((a) => a.includes(tech.toLowerCase()))
      if (!coveredByAllowed) return `mentions "${tech}", which is not in the provided facts`
    }
  }
  return null
}

export async function explainWithLlm(model: TextProvider | null, r: MatchResult, p: MatchProfile, c: MatchChallenge): Promise<ExplanationResult> {
  if (!model) return { text: r.explanation, source: 'template' }
  const facts = {
    challenge: { title: c.title, technologies: c.technologies, difficulty: c.difficulty, field: c.field },
    engineerSkills: p.skills.map((s) => s.name),
    relevantSkills: r.relevantSkills.map((s) => ({ name: s.name, strength: s.strength, evidence: s.evidence })),
    skillsListedByChallengeButMissingFromProfile: r.missing,
    semanticSimilarity: r.semanticSimilarity,
  }
  const prompt = `You write short, factual match explanations for an engineering recruitment platform.
Use ONLY the JSON facts below. Rules:
- Do not claim the engineer has any skill, experience, employer, years of experience or certification not listed in engineerSkills.
- "self-declared" skills must be described as listed on the profile, not as proven.
- Do not mention scores, percentages, hiring chances or personal characteristics.
- Mention at most two missing skills, framed as things to learn.
- 2 sentences, max 55 words, second person ("you").
Return JSON: {"summary": "..."}

FACTS:
${JSON.stringify(facts)}`
  try {
    const raw = await model.generateJson(prompt)
    const summary = String((JSON.parse(raw) as { summary?: unknown }).summary ?? '').trim()
    const allowed = [...p.skills.map((s) => s.name), ...c.technologies, c.title, c.field]
    const problem = validateExplanation(summary, allowed)
    if (problem) return { text: r.explanation, source: 'template', rejectedReason: problem }
    return { text: summary, source: 'llm' }
  } catch (e) {
    return { text: r.explanation, source: 'template', rejectedReason: e instanceof Error ? e.message : 'LLM error' }
  }
}
