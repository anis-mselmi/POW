import type {
  Application,
  Certificate,
  ChallengeSubmission,
  Evaluation,
  Integration,
  InterviewInvitation,
  Notification,
  QuizAttempt,
  RecruitmentApplication,
  Report,
  SubmissionStatus,
} from '@/types'

const d = (day: string, time = '10:00') => `2026-${day}T${time}:00.000Z`

export const applications: Application[] = [
  { id: 'a-1', challengeId: 'ch-a11y-audit', engineerId: 'e-yasmine', status: 'completed', motivation: 'Accessibility is something I care about and practise daily.', appliedAt: d('09-02'), updatedAt: d('09-21') },
  { id: 'a-2', challengeId: 'ch-ai-reco', engineerId: 'e-yasmine', status: 'qualified', motivation: 'I want to work on interfaces that help clinicians make faster decisions.', appliedAt: d('10-08'), updatedAt: d('10-09') },
  { id: 'a-3', challengeId: 'ch-oss-i18n', engineerId: 'e-yasmine', status: 'applied', motivation: 'I speak French and Arabic and would like to help localise gridctl.', appliedAt: d('10-15'), updatedAt: d('10-15') },
  { id: 'a-4', challengeId: 'ch-spring-api', engineerId: 'e-lucas', status: 'completed', motivation: 'Latency optimisation is exactly what I did during my last internship.', appliedAt: d('09-22'), updatedAt: d('10-06') },
  { id: 'a-5', challengeId: 'ch-ml-inference', engineerId: 'e-amina', status: 'completed', motivation: 'My thesis covered quantisation of vision models.', appliedAt: d('09-21'), updatedAt: d('10-04') },
  { id: 'a-6', challengeId: 'ch-docker-debug', engineerId: 'e-karim', status: 'submitted', motivation: 'I debug compose stacks for a living.', appliedAt: d('10-01'), updatedAt: d('10-12') },
  { id: 'a-7', challengeId: 'ch-figma-dashboard', engineerId: 'e-sofia', status: 'completed', motivation: 'Dashboards are my favourite design problem.', appliedAt: d('09-21'), updatedAt: d('10-02') },
  { id: 'a-8', challengeId: 'ch-api-tests', engineerId: 'e-daniel', status: 'submitted', motivation: 'I have built similar suites for two fintech clients.', appliedAt: d('09-25'), updatedAt: d('10-14') },
  { id: 'a-9', challengeId: 'ch-react-auth', engineerId: 'e-mei', status: 'submitted', motivation: 'I have fixed this exact flash-of-content bug before.', appliedAt: d('10-03'), updatedAt: d('10-16') },
  { id: 'a-10', challengeId: 'ch-spring-api', engineerId: 'e-omar', status: 'submitted', motivation: 'I want to grow from Python into the Java ecosystem.', appliedAt: d('09-28'), updatedAt: d('10-13') },
  { id: 'a-11', challengeId: 'ch-pg-query', engineerId: 'e-omar', status: 'qualified', motivation: 'Query tuning is my strongest skill.', appliedAt: d('10-10'), updatedAt: d('10-11') },
  { id: 'a-12', challengeId: 'ch-a11y-audit', engineerId: 'e-mei', status: 'applied', motivation: 'I would love to sharpen my accessibility testing.', appliedAt: d('10-14'), updatedAt: d('10-14') },
]

const attempt = (id: string, quizId: string, challengeId: string, engineerId: string, score: number, day: string): QuizAttempt => ({
  id,
  quizId,
  challengeId,
  engineerId,
  answers: {},
  score,
  correctCount: Math.round((score / 100) * 6),
  total: 6,
  passed: score >= 70,
  timedOut: false,
  startedAt: d(day, '09:00'),
  completedAt: d(day, '09:07'),
})

export const attempts: QuizAttempt[] = [
  attempt('att-1', 'quiz-react', 'ch-a11y-audit', 'e-yasmine', 83, '09-03'),
  attempt('att-2', 'quiz-typescript', 'ch-ai-reco', 'e-yasmine', 100, '10-09'),
  attempt('att-3', 'quiz-spring', 'ch-spring-api', 'e-lucas', 100, '09-23'),
  attempt('att-4', 'quiz-ml', 'ch-ml-inference', 'e-amina', 83, '09-22'),
  attempt('att-5', 'quiz-git', 'ch-docker-debug', 'e-karim', 83, '10-02'),
  attempt('att-6', 'quiz-ux', 'ch-figma-dashboard', 'e-sofia', 100, '09-22'),
  attempt('att-7', 'quiz-typescript', 'ch-api-tests', 'e-daniel', 83, '09-26'),
  attempt('att-8', 'quiz-react', 'ch-react-auth', 'e-mei', 83, '10-04'),
  attempt('att-9', 'quiz-spring', 'ch-spring-api', 'e-omar', 50, '09-29'),
  attempt('att-10', 'quiz-spring', 'ch-spring-api', 'e-omar', 83, '09-30'),
  attempt('att-11', 'quiz-sql', 'ch-pg-query', 'e-omar', 100, '10-11'),
]

const ev = (status: SubmissionStatus, day: string, by: string, note?: string) => ({ status, at: d(day), by, note })

export const submissions: ChallengeSubmission[] = [
  {
    id: 's-1', challengeId: 'ch-a11y-audit', engineerId: 'e-yasmine', status: 'accepted',
    prUrl: 'https://github.com/skillbridge-demo/lumen-ui/pull/42', repoUrl: 'https://github.com/skillbridge-demo-yasmine/lumen-ui', figmaUrl: '',
    explanation: 'Audited 10 components with axe and manual screen-reader passes (NVDA, VoiceOver). Fixed focus trapping in Dialog, roving tabindex in Tabs, missing aria-expanded on Menu, combobox announcements, and colour contrast on disabled buttons. Added jest-axe tests for each fix.',
    supportingLinks: ['https://github.com/skillbridge-demo/lumen-ui/blob/main/AUDIT.md'],
    milestonesDone: ['Set up Storybook', 'Audit components', 'Prioritise issues', 'Fix top five', 'Add axe tests'],
    history: [ev('draft', '09-05', 'Yasmine Ben Ali'), ev('submitted', '09-12', 'Yasmine Ben Ali'), ev('under-review', '09-14', 'Élodie Martin'), ev('accepted', '09-20', 'Élodie Martin', 'Excellent audit — clear and well prioritised.')],
    createdAt: d('09-05'), updatedAt: d('09-20'),
  },
  {
    id: 's-2', challengeId: 'ch-ai-reco', engineerId: 'e-yasmine', status: 'draft',
    prUrl: '', repoUrl: 'https://github.com/skillbridge-demo-yasmine/helix-reco-panel', figmaUrl: '', explanation: '', supportingLinks: [],
    milestonesDone: ['Run the mock API', 'Design component states'],
    history: [ev('draft', '10-10', 'Yasmine Ben Ali')],
    createdAt: d('10-10'), updatedAt: d('10-14'),
  },
  {
    id: 's-3', challengeId: 'ch-spring-api', engineerId: 'e-lucas', status: 'accepted',
    prUrl: 'https://github.com/skillbridge-demo/novagrid-readings-api/pull/7', repoUrl: 'https://github.com/skillbridge-demo-lucas/novagrid-readings-api', figmaUrl: '',
    explanation: 'Replaced the lazy-loaded sensor collection with an entity graph (removed 400+ queries per request), added a composite index on (station_id, recorded_at), and cached station metadata in Redis with a 60s TTL. p95 dropped from 1.8s to 210ms under the provided k6 profile. Added @DataJpaTest coverage for the new repository queries.',
    supportingLinks: ['https://github.com/skillbridge-demo/novagrid-readings-api/pull/7#k6-results'],
    milestonesDone: ['Reproduce the baseline with the k6 script', 'Identify the top three bottlenecks', 'Implement query and caching fixes', 'Add repository tests', 'Document results and trade-offs'],
    history: [ev('draft', '09-24', 'Lucas Moreau'), ev('submitted', '10-01', 'Lucas Moreau'), ev('under-review', '10-02', 'Rafael Costa'), ev('accepted', '10-05', 'Rafael Costa', 'Great measurements and very clean PR.')],
    createdAt: d('09-24'), updatedAt: d('10-05'),
  },
  {
    id: 's-4', challengeId: 'ch-ml-inference', engineerId: 'e-amina', status: 'accepted',
    prUrl: 'https://github.com/skillbridge-demo/helix-triage-inference/pull/12', repoUrl: '', figmaUrl: '',
    explanation: 'Vectorised preprocessing with NumPy, exported to ONNX and applied dynamic INT8 quantisation. CPU latency improved by 52% (148ms → 71ms per study) with AUROC change of −0.2%. Results notebook included with reproducible seeds.',
    supportingLinks: [],
    milestonesDone: ['Baseline profiling', 'Preprocessing optimisation', 'ONNX export / quantisation', 'Accuracy validation', 'Report'],
    history: [ev('draft', '09-23', 'Amina Diallo'), ev('submitted', '09-30', 'Amina Diallo'), ev('under-review', '10-01', 'Claire Dubois'), ev('accepted', '10-03', 'Claire Dubois')],
    createdAt: d('09-23'), updatedAt: d('10-03'),
  },
  {
    id: 's-5', challengeId: 'ch-docker-debug', engineerId: 'e-karim', status: 'submitted',
    prUrl: 'https://github.com/skillbridge-demo/orbitly-compose-stack/pull/3', repoUrl: '', figmaUrl: '',
    explanation: 'Root causes: healthcheck hit /health before migrations finished, API read PORT as a string with a trailing newline from the env file, and Nginx upstream used the wrong service name. Added depends_on with service_healthy, fixed env parsing, corrected upstream.',
    supportingLinks: [],
    milestonesDone: ['Reproduce crash loop', 'Fix healthcheck and startup order', 'Fix proxy configuration', 'Write incident report'],
    history: [ev('draft', '10-03', 'Karim Haddad'), ev('submitted', '10-12', 'Karim Haddad')],
    createdAt: d('10-03'), updatedAt: d('10-12'),
  },
  {
    id: 's-6', challengeId: 'ch-figma-dashboard', engineerId: 'e-sofia', status: 'accepted',
    prUrl: '', repoUrl: '', figmaUrl: 'https://www.figma.com/file/skillbridge-demo-sofia-dashboard',
    explanation: 'Reduced 23 widgets to 9 grouped into three tasks (monitor, investigate, report). New layout puts the three north-star metrics first, uses a 12-column grid, and every colour pair passes AA. Component sheet includes 14 variants.',
    supportingLinks: [],
    milestonesDone: ['Review interview notes', 'Define IA', 'Design desktop and mobile layouts', 'Build component sheet', 'Write rationale'],
    history: [ev('draft', '09-22', 'Sofia Rossi'), ev('submitted', '09-28', 'Sofia Rossi'), ev('under-review', '09-29', 'Élodie Martin'), ev('accepted', '10-01', 'Élodie Martin')],
    createdAt: d('09-22'), updatedAt: d('10-01'),
  },
  {
    id: 's-7', challengeId: 'ch-api-tests', engineerId: 'e-daniel', status: 'revision-requested',
    prUrl: 'https://github.com/skillbridge-demo/quantia-api-tests/pull/5', repoUrl: '', figmaUrl: '',
    explanation: 'Implemented 61 Playwright API tests across 14 endpoints with shared auth fixtures. CI workflow runs on every PR.',
    supportingLinks: [],
    milestonesDone: ['Read the spec', 'Set up fixtures and auth', 'Cover happy paths', 'Cover error cases'],
    history: [ev('draft', '09-27', 'Daniel Okafor'), ev('submitted', '10-08', 'Daniel Okafor'), ev('under-review', '10-09', 'Inès Laurent'), ev('revision-requested', '10-11', 'Inès Laurent', 'Please add negative auth cases and wire the CI workflow.')],
    createdAt: d('09-27'), updatedAt: d('10-11'),
  },
  {
    id: 's-8', challengeId: 'ch-react-auth', engineerId: 'e-mei', status: 'submitted',
    prUrl: 'https://github.com/skillbridge-demo/novagrid-console-auth/pull/18', repoUrl: '', figmaUrl: '',
    explanation: 'Moved guarding into a route loader so private routes never render before the session check. Session is restored from a refresh-token cookie on boot, and token refresh is de-duplicated with a shared promise to avoid race conditions. Added 9 tests with Testing Library and MSW.',
    supportingLinks: [],
    milestonesDone: ['Reproduce the three reported bugs', 'Fix route guarding', 'Implement session persistence and refresh', 'Add tests', 'Write PR summary'],
    history: [ev('draft', '10-05', 'Mei Lin'), ev('submitted', '10-16', 'Mei Lin')],
    createdAt: d('10-05'), updatedAt: d('10-16'),
  },
  {
    id: 's-9', challengeId: 'ch-spring-api', engineerId: 'e-omar', status: 'under-review',
    prUrl: 'https://github.com/skillbridge-demo/novagrid-readings-api/pull/9', repoUrl: '', figmaUrl: '',
    explanation: 'Rewrote the aggregation as a single native query with window functions and added a covering index. p95 is now 340ms. I did not add caching to keep the change small.',
    supportingLinks: [],
    milestonesDone: ['Reproduce the baseline with the k6 script', 'Identify the top three bottlenecks', 'Implement query and caching fixes'],
    history: [ev('draft', '10-01', 'Omar Trabelsi'), ev('submitted', '10-13', 'Omar Trabelsi'), ev('under-review', '10-15', 'Rafael Costa')],
    createdAt: d('10-01'), updatedAt: d('10-15'),
  },
]

export const evaluations: Evaluation[] = [
  { id: 'ev-1', submissionId: 's-1', reviewerId: 'ext-elodie', reviewerName: 'Élodie Martin', scores: { correctness: 5, codeQuality: 4, problemSolving: 5, testing: 4, documentation: 5, communication: 5 }, feedback: 'Excellent audit — findings were accurate, well prioritised and the fixes were minimal and well tested.', decision: 'accepted', recommendInterview: true, createdAt: d('09-20') },
  { id: 'ev-2', submissionId: 's-3', reviewerId: 'u-reviewer-rafael', reviewerName: 'Rafael Costa', scores: { correctness: 5, codeQuality: 5, problemSolving: 5, testing: 4, documentation: 5, communication: 4 }, feedback: 'Great measurements and a very clean PR. The Redis TTL trade-off was well argued.', decision: 'accepted', recommendInterview: true, createdAt: d('10-05') },
  { id: 'ev-3', submissionId: 's-4', reviewerId: 'u-reviewer-claire', reviewerName: 'Claire Dubois', scores: { correctness: 5, codeQuality: 4, problemSolving: 5, testing: 4, documentation: 5, communication: 5 }, feedback: 'Rigorous benchmark and honest accuracy reporting. Exactly what we look for.', decision: 'accepted', recommendInterview: true, createdAt: d('10-03') },
  { id: 'ev-4', submissionId: 's-6', reviewerId: 'ext-elodie', reviewerName: 'Élodie Martin', scores: { correctness: 5, codeQuality: 5, problemSolving: 4, testing: 3, documentation: 5, communication: 5 }, feedback: 'Strong IA work and a reusable component sheet.', decision: 'accepted', recommendInterview: false, createdAt: d('10-01') },
  { id: 'ev-5', submissionId: 's-7', reviewerId: 'ext-ines', reviewerName: 'Inès Laurent', scores: { correctness: 3, codeQuality: 4, problemSolving: 3, testing: 3, documentation: 3, communication: 4 }, feedback: 'Good structure. Please add negative auth cases and wire the CI workflow before we can accept.', decision: 'revision-requested', recommendInterview: false, createdAt: d('10-11') },
]

export const certificates: Certificate[] = [
  { id: 'SB-2026-0377', submissionId: 's-4', engineerId: 'e-amina', companyId: 'c-helix', challengeId: 'ch-ml-inference', challengeTitle: 'Improve a machine learning inference pipeline', summary: 'Reduced CPU inference latency by 52% via vectorised preprocessing, ONNX export and INT8 quantisation, with AUROC within 0.2%.', technologies: ['Python', 'PyTorch', 'ONNX'], reviewerId: 'u-reviewer-claire', reviewerName: 'Claire Dubois', overallScore: 93, issuedAt: d('10-04'), status: 'valid' },
  { id: 'SB-2026-0398', submissionId: 's-3', engineerId: 'e-lucas', companyId: 'c-novagrid', challengeId: 'ch-spring-api', challengeTitle: 'Optimize a Spring Boot REST API', summary: 'Cut p95 latency from 1.8s to 210ms by removing N+1 queries, adding a composite index and Redis caching, with repository tests.', technologies: ['Java', 'Spring Boot', 'PostgreSQL', 'Redis'], reviewerId: 'u-reviewer-rafael', reviewerName: 'Rafael Costa', overallScore: 93, issuedAt: d('10-06'), status: 'valid' },
  { id: 'SB-2026-0412', submissionId: 's-1', engineerId: 'e-yasmine', companyId: 'c-lumen', challengeId: 'ch-a11y-audit', challengeTitle: 'Accessibility audit of a React component library', summary: 'Audited 10 components against WCAG 2.2 AA and fixed the five most severe issues with automated jest-axe coverage.', technologies: ['React', 'TypeScript', 'Accessibility'], reviewerId: 'ext-elodie', reviewerName: 'Élodie Martin', overallScore: 93, issuedAt: d('09-21'), status: 'valid' },
  { id: 'SB-2026-0421', submissionId: 's-6', engineerId: 'e-sofia', companyId: 'c-lumen', challengeId: 'ch-figma-dashboard', challengeTitle: 'Redesign a Figma analytics dashboard', summary: 'Restructured a 23-widget dashboard into a task-based layout with an AA-compliant component sheet.', technologies: ['Figma', 'Design Systems', 'Accessibility'], reviewerId: 'ext-elodie', reviewerName: 'Élodie Martin', overallScore: 90, issuedAt: d('10-02'), status: 'valid' },
]

const rh = (stage: RecruitmentApplication['stage'], day: string, by: string, note?: string) => ({ status: stage, at: d(day), by, note })

export const recruitment: RecruitmentApplication[] = [
  { id: 'r-1', engineerId: 'e-lucas', companyId: 'c-novagrid', challengeId: 'ch-spring-api', vacancyId: 'v-novagrid-backend', stage: 'interview', notes: 'Strong performance work. Technical interview with platform team.', history: [rh('qualified', '09-23', 'System'), rh('challenge-completed', '10-05', 'System'), rh('shortlisted', '10-07', 'Leila Mansour'), rh('interview', '10-09', 'Lucas Moreau', 'Invitation accepted')], updatedAt: d('10-09') },
  { id: 'r-2', engineerId: 'e-mei', companyId: 'c-novagrid', challengeId: 'ch-react-auth', vacancyId: 'v-novagrid-frontend', stage: 'qualified', notes: '', history: [rh('qualified', '10-04', 'System')], updatedAt: d('10-04') },
  { id: 'r-3', engineerId: 'e-omar', companyId: 'c-novagrid', challengeId: 'ch-spring-api', vacancyId: 'v-novagrid-backend', stage: 'qualified', notes: 'Second attempt on quiz. Submission under review.', history: [rh('qualified', '09-30', 'System')], updatedAt: d('09-30') },
  { id: 'r-4', engineerId: 'e-amina', companyId: 'c-helix', challengeId: 'ch-ml-inference', vacancyId: 'v-helix-ml', stage: 'offer', notes: 'Offer sent 14 Oct.', history: [rh('qualified', '09-22', 'System'), rh('challenge-completed', '10-03', 'System'), rh('shortlisted', '10-04', 'Thomas Weber'), rh('interview', '10-07', 'Amina Diallo'), rh('offer', '10-14', 'Thomas Weber')], updatedAt: d('10-14') },
  { id: 'r-5', engineerId: 'e-yasmine', companyId: 'c-helix', challengeId: 'ch-ai-reco', vacancyId: 'v-helix-fullstack', stage: 'qualified', notes: '', history: [rh('qualified', '10-09', 'System')], updatedAt: d('10-09') },
  { id: 'r-6', engineerId: 'e-yasmine', companyId: 'c-lumen', challengeId: 'ch-a11y-audit', vacancyId: 'v-lumen-ds', stage: 'shortlisted', notes: 'Recommended by reviewer after a11y audit.', history: [rh('qualified', '09-03', 'System'), rh('challenge-completed', '09-20', 'System'), rh('shortlisted', '10-16', 'Lumen Talent Team')], updatedAt: d('10-16') },
  { id: 'r-7', engineerId: 'e-daniel', companyId: 'c-quantia', challengeId: 'ch-api-tests', stage: 'rejected', notes: 'No open QA vacancy this quarter; kept in talent pool.', history: [rh('qualified', '09-26', 'System'), rh('rejected', '10-12', 'Quantia Talent Team', 'No open vacancy')], updatedAt: d('10-12') },
]

export const invitations: InterviewInvitation[] = [
  { id: 'inv-1', recruitmentId: 'r-1', engineerId: 'e-lucas', companyId: 'c-novagrid', vacancyId: 'v-novagrid-backend', recruiterName: 'Leila Mansour', scheduledAt: d('10-24', '14:00'), format: 'video', message: 'We loved your Spring Boot contribution. Let’s discuss the backend role with the platform team.', status: 'accepted', createdAt: d('10-07'), respondedAt: d('10-09') },
  { id: 'inv-2', recruitmentId: 'r-6', engineerId: 'e-yasmine', companyId: 'c-lumen', vacancyId: 'v-lumen-ds', recruiterName: 'Lumen Talent Team', scheduledAt: d('10-27', '16:00'), format: 'video', message: 'Élodie recommended you after your accessibility audit. Would you like to talk about our Design Systems role?', status: 'pending', createdAt: d('10-16') },
]

const n = (id: string, userId: string, kind: Notification['kind'], title: string, body: string, link: string, day: string, read = false): Notification => ({ id, userId, kind, title, body, link, read, createdAt: d(day, '08:30') })

export const notifications: Notification[] = [
  n('n-1', 'u-eng-yasmine', 'interview', 'Interview invitation from Lumen Studio', 'Frontend Engineer, Design Systems — 27 Oct, video call.', '/recruitment', '10-16'),
  n('n-2', 'u-eng-yasmine', 'quiz', 'TypeScript qualification passed', 'You scored 100% and unlocked “Build an AI recommendation component”.', '/workspace/ch-ai-reco', '10-09'),
  n('n-3', 'u-eng-yasmine', 'certificate', 'Certificate issued', 'Lumen Studio approved your contribution certificate SB-2026-0412.', '/certificates/SB-2026-0412', '09-21', true),
  n('n-4', 'u-eng-yasmine', 'application', 'Application received', 'Your application to “Add i18n support to the gridctl open-source CLI” was submitted.', '/challenges/ch-oss-i18n', '10-15', true),
  n('n-5', 'u-company-nadia', 'submission', 'New submission received', 'Mei Lin submitted a solution to “Fix a React authentication flow”.', '/company', '10-16'),
  n('n-6', 'u-company-nadia', 'recruitment', 'Interview confirmed', 'Lucas Moreau accepted the interview for Backend Engineer.', '/recruiter/pipeline', '10-09', true),
  n('n-7', 'u-reviewer-rafael', 'submission', 'Submission awaiting review', 'Mei Lin — Fix a React authentication flow.', '/reviewer/submissions/s-8', '10-16'),
  n('n-8', 'u-reviewer-rafael', 'submission', 'Review in progress', 'Omar Trabelsi — Optimize a Spring Boot REST API.', '/reviewer/submissions/s-9', '10-15', true),
  n('n-9', 'u-recruiter-leila', 'recruitment', 'New qualified candidate', 'Mei Lin qualified for “Fix a React authentication flow”.', '/recruiter/pipeline', '10-04'),
  n('n-10', 'u-recruiter-leila', 'interview', 'Invitation accepted', 'Lucas Moreau accepted the interview on 24 Oct.', '/recruiter/pipeline', '10-09', true),
  n('n-11', 'u-admin-alex', 'moderation', 'New verification request', 'Orbitly requested company verification.', '/admin', '10-13'),
  n('n-12', 'u-admin-alex', 'moderation', 'Challenge reported', '“Debug a Docker deployment” was reported for scope concerns.', '/admin', '10-14'),
  n('n-13', 'u-eng-lucas', 'interview', 'Interview scheduled', 'NovaGrid Systems — 24 Oct, 14:00 UTC.', '/recruitment', '10-09'),
  n('n-14', 'u-eng-daniel', 'feedback', 'Revision requested', 'Quantia Finance requested changes on your API test suite.', '/workspace/ch-api-tests', '10-11'),
]

export const integrations: Integration[] = [
  { id: 'int-1', engineerId: 'e-yasmine', provider: 'github', url: 'https://github.com/skillbridge-demo-yasmine', linked: true, linkedAt: d('09-02'), metadata: [{ label: 'Public repositories', value: '24' }, { label: 'Pull requests (sample)', value: '38 merged' }, { label: 'Top languages', value: 'TypeScript, Java' }] },
  { id: 'int-2', engineerId: 'e-yasmine', provider: 'linkedin', url: 'https://www.linkedin.com/in/skillbridge-demo-yasmine', linked: true, linkedAt: d('09-02'), metadata: [{ label: 'Headline', value: 'Software Engineering Student' }] },
  { id: 'int-3', engineerId: 'e-lucas', provider: 'github', url: 'https://github.com/skillbridge-demo-lucas', linked: true, linkedAt: d('09-20'), metadata: [{ label: 'Public repositories', value: '17' }] },
  { id: 'int-4', engineerId: 'e-sofia', provider: 'figma', url: 'https://www.figma.com/@skillbridge-demo-sofia', linked: true, linkedAt: d('09-19'), metadata: [{ label: 'Community files', value: '9' }] },
  { id: 'int-5', engineerId: 'e-karim', provider: 'gitlab', url: 'https://gitlab.com/skillbridge-demo-karim', linked: true, linkedAt: d('09-30'), metadata: [{ label: 'Projects', value: '12' }] },
]

export const reports: Report[] = [
  { id: 'rep-1', type: 'challenge', targetId: 'ch-docker-debug', targetLabel: 'Debug a Docker deployment — Orbitly', reason: 'Scope larger than stated effort', details: 'The incident write-up plus three separate fixes feels closer to 8 hours than the stated 4.', reporterId: 'u-eng-karim', reporterName: 'Karim Haddad', status: 'investigating', createdAt: d('10-14'), updatedAt: d('10-15') },
  { id: 'rep-2', type: 'user', targetId: 'ext-quickhire', targetLabel: 'Account “quickhire-agency”', reason: 'Spam / off-platform recruiting', details: 'Messaged several engineers asking them to pay for “guaranteed placement”.', reporterId: 'u-company-nadia', reporterName: 'Nadia Karimi', status: 'open', createdAt: d('10-16'), updatedAt: d('10-16') },
  { id: 'rep-3', type: 'dispute', targetId: 's-7', targetLabel: 'Submission — Implement automated API tests', reason: 'Clarification on revision scope', details: 'The CI wiring requested in the revision was listed as optional in the original brief.', reporterId: 'u-eng-daniel', reporterName: 'Daniel Okafor', status: 'open', createdAt: d('10-12'), updatedAt: d('10-12') },
  { id: 'rep-4', type: 'company-verification', targetId: 'c-orbitly', targetLabel: 'Orbitly', reason: 'Verification request', details: 'Company registration documents and domain email submitted for review.', reporterId: 'ext-orbitly', reporterName: 'Jonas Becker (Orbitly)', status: 'open', createdAt: d('10-13'), updatedAt: d('10-13') },
]
