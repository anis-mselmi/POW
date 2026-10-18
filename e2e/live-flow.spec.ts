import { expect, test, type Page } from '@playwright/test'

const run = Date.now().toString(36)

async function switchTo(page: Page, name: string) {
  await page.getByRole('button', { name: 'Switch demo account' }).click()
  await page.getByRole('menuitem', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

async function liveRegister(page: Page, opts: { name: string; email: string; role?: 'engineer' | 'company' }) {
  await page.goto('/account')
  const signOut = page.getByRole('main').getByRole('button', { name: 'Sign out' })
  await page.getByRole('main').getByRole('button', { name: /^(Sign out|Create account)$/ }).first().waitFor()
  if (await signOut.isVisible()) {
    await signOut.click()
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel('Full name').fill(opts.name)
  if (opts.role) await page.getByRole('button', { name: opts.role, exact: true }).click()
  await page.getByLabel('Email').fill(opts.email)
  await page.getByLabel('Password').fill('correct horse battery staple')
  await page.getByRole('button', { name: 'Create live account' }).click()
  await expect(page.getByRole('heading', { name: `Signed in as ${opts.name}` })).toBeVisible()
}

test('live mode: AI matching, honest integrations, evidence checks, company verification and admin review', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/select-role')
  await page.getByRole('button', { name: /Yasmine Ben Ali/ }).click()

  // AI matching is labelled with its source and model.
  await page.getByRole('link', { name: 'Challenges', exact: true }).click()
  await expect(page.getByText('· ranked by match score')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('AI', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('rules', { exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'Fix a React authentication flow' }).click()
  await expect(page.getByText(/Embeddings · gemini-embedding-001/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Relevant skills · similarity')).toBeVisible()

  // Real account, separate from demo identities. Integrations without credentials are reported as unavailable.
  await liveRegister(page, { name: 'Live Engineer', email: `eng-${run}@e2e.test` })
  await expect(page.getByText('Gemini', { exact: false }).first()).toBeVisible()
  await page.goto('/integrations')
  await expect(page.getByText('Connection unavailable')).toHaveCount(3)
  await page.getByLabel('LinkedIn profile URL').fill('https://www.linkedin.com/in/live-engineer-demo')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Provided · not verified')).toBeVisible()

  // Evidence check against the real GitHub API (public PR, unauthenticated) — authorship stays unverified.
  await page.goto('/workspace/ch-ai-reco/submit')
  await page.getByLabel(/GitHub pull request URL/).fill('https://github.com/facebook/react/pull/1')
  await page.getByLabel('Technical explanation').fill('Built the ranked panel with explanation chips, keyboard navigation and graceful degradation when the model is down.')
  await page.getByRole('button', { name: /Submit for review/ }).click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(page.getByText('Evidence checked by the SkillBridge API')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/Authorship unverified — submitter has no connected GitHub account/)).toBeVisible()
  await expect(page.locator('a[href="https://github.com/facebook/react/pull/1"]').filter({ hasText: /react#1/ })).toBeVisible()
  await expect(page.getByText('@benjamn')).toBeVisible()

  // Company verification with a real document upload and automated checks.
  await liveRegister(page, { name: 'Proofline Owner', email: `owner-${run}@e2e.test`, role: 'company' })
  await switchTo(page, 'Nadia Karimi')
  await page.goto('/company/verification')
  const fields: [string | RegExp, string][] = [
    ['Legal company name', `Proofline Labs ${run}`],
    ['Country (ISO code)', 'TN'],
    ['Business registration number', `RNE-${run}`],
    ['Official website', 'https://example.com'],
    ['Company email domain', 'example.com'],
    ['Registered address', '1 Avenue Habib Bourguiba, Tunis'],
    ['Authorized representative', 'Proofline Owner'],
    [/Representative.s role/, 'CEO'],
  ]
  for (const [label, value] of fields) await page.getByLabel(label).fill(value)
  await page.getByRole('button', { name: 'Save details' }).click()
  await expect(page.getByText('Company details saved')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({ name: 'registration.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% e2e test document\n') })
  await expect(page.getByText('registration.pdf')).toBeVisible()
  await page.getByRole('button', { name: /Submit for verification/ }).click()
  await expect(page.getByText('Verification pending')).toBeVisible()
  await expect(page.getByText('Official business registry')).toBeVisible()
  await expect(page.getByText(/No authoritative registry API adapter/)).toBeVisible()

  // Admin review through server-side authorization.
  await liveRegister(page, { name: 'E2E Admin', email: 'admin@e2e.test' })
  await switchTo(page, 'Alex Morgan')
  await page.goto('/admin')
  const row = page.getByRole('row', { name: new RegExp(`Proofline Labs ${run}`) })
  await row.getByRole('button', { name: 'Review' }).click()
  await page.getByRole('button', { name: 'More information required' }).click()
  await page.getByLabel('Decision note').fill('Please upload a tax registration certificate.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded: More information required')).toBeVisible()
  await page.getByRole('tab', { name: 'Live · audit trail' }).click()
  await expect(page.getByText('company.verification_more_information_required')).toBeVisible()
  await page.getByRole('tab', { name: 'Live · fraud monitoring' }).click()
  await expect(page.getByText(/never suspend or ban anyone automatically/)).toBeVisible()
})
