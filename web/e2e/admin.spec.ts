import { expect, test, type Page } from '@playwright/test'

async function signInAs(page: Page, name: string) {
  await page.goto('/select-role')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

test('an engineer reports a challenge; the admin triages it and sees AI status and pilot data', async ({ page }) => {
  await signInAs(page, 'Yasmine Ben Ali')
  await page.goto('/challenges')
  await page.getByLabel('Search challenges').fill('Docker')
  await page.getByRole('link', { name: 'Debug a Docker deployment' }).click()
  await page.getByRole('button', { name: /Report/ }).click()
  await page.getByLabel('Details').fill('The write-up plus three fixes looks like more than the stated effort cap.')
  await page.getByRole('button', { name: 'Submit report' }).click()
  await expect(page.getByText('Report filed')).toBeVisible()

  await signInAs(page, 'Alex Morgan')
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Trust & Safety' })).toBeVisible()
  const orbitly = page.getByRole('row').filter({ hasText: 'Orbitly' })
  await orbitly.getByRole('button', { name: 'Review' }).click()
  await page.getByLabel('Decision note').fill('Registration extract missing; asked for the official registry document.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded: More information required')).toBeVisible()
  await page.getByRole('tab', { name: 'Reports & fraud flags' }).click()
  const report = page.locator('div').filter({ hasText: 'The write-up plus three fixes' }).filter({ has: page.getByRole('button', { name: 'investigating' }) }).last()
  await report.getByRole('button', { name: 'investigating' }).click()
  await expect(report.getByText('investigating', { exact: true })).toBeVisible()

  await page.getByRole('tab', { name: 'AI status & pilot data' }).click()
  await expect(page.getByText('Serving')).toBeVisible()
  await expect(page.getByLabel('Ranking outcomes')).toContainText('/ 300')
  await expect(page.getByText('Real users only · synthetic and demo data excluded')).toBeVisible()

  await page.getByRole('tab', { name: 'Audit trail' }).click()
  await expect(page.getByText(/auth\.demo_login/).first()).toBeVisible()
})
