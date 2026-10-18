import { test } from '@playwright/test'

const OUT = process.env.SHOT_DIR
test.skip(!OUT, 'Set SHOT_DIR to capture screenshots')

const pages: [string, string, string | null][] = [
  ['landing', '/', null],
  ['select-role', '/select-role', null],
  ['engineer-dashboard', '/engineer', 'u-eng-yasmine'],
  ['marketplace', '/challenges', 'u-eng-yasmine'],
  ['challenge-details', '/challenges/ch-react-auth', 'u-eng-yasmine'],
  ['workspace', '/workspace/ch-ai-reco', 'u-eng-yasmine'],
  ['profile', '/engineer/profile', 'u-eng-yasmine'],
  ['company-dashboard', '/company', 'u-company-nadia'],
  ['challenge-form', '/company/challenges/new', 'u-company-nadia'],
  ['reviewer', '/reviewer', 'u-reviewer-rafael'],
  ['evaluation', '/reviewer/submissions/s-8', 'u-reviewer-rafael'],
  ['certificate', '/certificates/SB-2026-0412', 'u-eng-yasmine'],
  ['verify', '/verify/SB-2026-0398', null],
  ['portfolio', '/portfolio/e-yasmine', null],
  ['pipeline', '/recruiter/pipeline', 'u-recruiter-leila'],
  ['recruiter', '/recruiter', 'u-recruiter-leila'],
  ['admin', '/admin', 'u-admin-alex'],
  ['integrations', '/integrations', 'u-eng-yasmine'],
]

for (const theme of ['light', 'dark'] as const) {
  test(`screens ${theme}`, async ({ page }) => {
    for (const [name, path, user] of pages) {
      await page.goto('/')
      await page.evaluate(([u, t]) => {
        const raw = JSON.parse(localStorage.getItem('skillbridge-ai') || '{"state":{},"version":1}')
        localStorage.setItem('skillbridge-ai', JSON.stringify({ ...raw, state: { ...raw.state, currentUserId: u, theme: t } }))
      }, [user, theme] as const)
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(600)
      await page.screenshot({ path: `${OUT}/${theme}-${name}.png`, fullPage: name === 'landing' })
    }
  })
}

test('mobile', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  for (const [name, path, user] of [['landing', '/', null], ['marketplace', '/challenges', 'u-eng-yasmine'], ['pipeline', '/recruiter/pipeline', 'u-recruiter-leila'], ['engineer-dashboard', '/engineer', 'u-eng-yasmine']] as const) {
    await page.goto('/')
    await page.evaluate((u) => {
      const raw = JSON.parse(localStorage.getItem('skillbridge-ai') || '{"state":{},"version":1}')
      localStorage.setItem('skillbridge-ai', JSON.stringify({ ...raw, state: { ...raw.state, currentUserId: u, theme: 'light' } }))
    }, user)
    await page.goto(path)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/mobile-${name}.png` })
  }
})
