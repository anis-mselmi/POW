import { expect, test, type Page } from '@playwright/test'

async function signInAs(page: Page, name: string) {
  await page.goto('/select-role')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

/** Recruitment on the API with seed_demo data: a recruiter shortlists and invites, the engineer accepts. */
test('recruiter shortlists and invites a qualified engineer, who accepts', async ({ page }) => {
  await signInAs(page, 'Leila Mansour')
  await page.goto('/recruiter/pipeline')
  const qualified = page.getByRole('region', { name: 'Qualified' })
  const card = qualified.locator('[draggable="true"]').filter({ hasText: 'Mei Lin' })
  await card.getByRole('button', { name: 'Shortlist' }).click()
  const shortlisted = page.getByRole('region', { name: 'Shortlisted' }).locator('[draggable="true"]').filter({ hasText: 'Mei Lin' })
  await shortlisted.getByRole('button', { name: /Invite to interview/ }).click()
  await page.getByRole('button', { name: /Send invitation/ }).click()
  await expect(page.getByText('Interview invitation sent')).toBeVisible()

  await signInAs(page, 'Mei Lin')
  await page.goto('/recruitment')
  const invite = page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).filter({ has: page.getByRole('button', { name: /Accept invitation/ }) })
  await invite.getByRole('button', { name: /Accept invitation/ }).click()
  await expect(page.getByText('Your recruitment status moved to Interview.')).toBeVisible()
  await page.reload()
  await expect(page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).getByText('Accepted', { exact: true }).first()).toBeVisible()
})

test('recruiter sees ranked applicants, the talent pool and a candidate with company-scoped feedback', async ({ page }) => {
  await signInAs(page, 'Leila Mansour')
  await page.goto('/recruiter')
  await expect(page.getByRole('heading', { name: 'Recruiter dashboard' })).toBeVisible()
  await expect(page.getByText('Applicants ranked for a challenge')).toBeVisible()
  await expect(page.getByText(/Relevance, not a hiring prediction/)).toBeVisible()
  await expect(page.getByText('Amina Diallo')).toBeVisible()

  await page.goto('/recruiter/pipeline')
  const interview = page.getByRole('region', { name: 'Interview' })
  await interview.getByText('Lucas Moreau', { exact: true }).click()
  await expect(page.getByRole('dialog').getByText(/Great measurements and a very clean PR/)).toBeVisible()
  await expect(page.getByRole('dialog').getByText('POW-2026-0398')).toBeVisible()
})
