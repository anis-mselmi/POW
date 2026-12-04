import type { CardChallenge, CardCompany } from '@/components/shared/ChallengeCard'

/** Fictional examples for the landing page only. They are not read from, or written to, the database. */

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()

type SampleCard = { challenge: Omit<CardChallenge, 'deadline'> & { deadline: null }; company: CardCompany; applicants: number }

const CARDS: SampleCard[] = [
  {
    challenge: {
      id: 'ch-spring-api',
      title: 'Optimize a Spring Boot REST API',
      summary: 'Cut p95 latency of the /readings endpoint from 1.8s to under 300ms without changing its contract.',
      category: 'hiring',
      difficulty: 'advanced',
      recruitmentOpportunity: true,
      technologies: ['Java', 'Spring Boot', 'PostgreSQL', 'Redis'],
      estimatedHours: 10,
      maxEffortHours: 14,
      compensation: {
        type: 'paid',
        amount: 450,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'NovaGrid Systems',
      initials: 'NG',
      color: '#2563EB',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 37,
  },
  {
    challenge: {
      id: 'ch-react-auth',
      title: 'Fix a React authentication flow',
      summary: 'Users get logged out on refresh and protected routes flash private content. Fix the session flow.',
      category: 'hiring',
      difficulty: 'intermediate',
      recruitmentOpportunity: true,
      technologies: ['React', 'TypeScript', 'React Router', 'Testing Library'],
      estimatedHours: 6,
      maxEffortHours: 8,
      compensation: {
        type: 'paid',
        amount: 300,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'NovaGrid Systems',
      initials: 'NG',
      color: '#2563EB',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 54,
  },
  {
    challenge: {
      id: 'ch-pg-query',
      title: 'Improve a PostgreSQL reporting query',
      summary: 'A monthly reconciliation report takes 42 seconds. Make it fast and keep the numbers identical.',
      category: 'paid',
      difficulty: 'intermediate',
      recruitmentOpportunity: false,
      technologies: ['SQL', 'PostgreSQL'],
      estimatedHours: 5,
      maxEffortHours: 6,
      compensation: {
        type: 'paid',
        amount: 400,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'Quantia Finance',
      initials: 'QF',
      color: '#7C3AED',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 29,
  },
  {
    challenge: {
      id: 'ch-figma-dashboard',
      title: 'Redesign a Figma analytics dashboard',
      summary: 'Redesign a cluttered client analytics dashboard into a clear, accessible layout in Figma.',
      category: 'paid',
      difficulty: 'intermediate',
      recruitmentOpportunity: false,
      technologies: ['Figma', 'Design Systems', 'Accessibility'],
      estimatedHours: 8,
      maxEffortHours: 10,
      compensation: {
        type: 'paid',
        amount: 500,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'Lumen Studio',
      initials: 'LS',
      color: '#DB2777',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 26,
  },
  {
    challenge: {
      id: 'ch-ml-inference',
      title: 'Improve a machine learning inference pipeline',
      summary: 'Reduce inference latency of an imaging triage model by 40% while keeping AUROC within 0.5%.',
      category: 'hiring',
      difficulty: 'expert',
      recruitmentOpportunity: true,
      technologies: ['Python', 'PyTorch', 'ONNX', 'Machine Learning'],
      estimatedHours: 14,
      maxEffortHours: 16,
      compensation: {
        type: 'paid',
        amount: 750,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'Helix Health Labs',
      initials: 'HX',
      color: '#0D9488',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 22,
  },
  {
    challenge: {
      id: 'ch-oss-i18n',
      title: 'Add i18n support to the gridctl open-source CLI',
      summary: 'Sponsored issue: extract user-facing strings and add French and Arabic translations.',
      category: 'open-source',
      difficulty: 'beginner',
      recruitmentOpportunity: false,
      technologies: ['TypeScript', 'Node.js', 'Git'],
      estimatedHours: 4,
      maxEffortHours: 6,
      compensation: {
        type: 'bounty',
        amount: 150,
        currency: 'EUR',
      },
      deadline: null,
    },
    company: {
      name: 'NovaGrid Systems',
      initials: 'NG',
      color: '#2563EB',
      verification: 'verified',
      synthetic: true,
    },
    applicants: 63,
  },
]

export const SAMPLE_CARDS = CARDS.map((c, i) => ({ ...c, challenge: { ...c.challenge, deadline: inDays(14 + i * 5) } }))

export const SAMPLE_CERTIFICATE = {
  publicId: 'POW-2026-0398',
  engineerName: 'Lucas Moreau',
  companyName: 'NovaGrid Systems',
  challengeTitle: 'Optimize a Spring Boot REST API',
  summary: 'Cut p95 latency from 1.8s to 210ms by removing N+1 queries, adding a composite index and Redis caching, with repository tests.',
  technologies: ['Java', 'Spring Boot', 'PostgreSQL', 'Redis'],
  reviewerName: 'Rafael Costa',
  overallScore: 93,
  issuedAt: '2026-10-06T10:00:00.000Z',
}
