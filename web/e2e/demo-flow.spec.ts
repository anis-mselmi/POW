import { expect, test, type Page } from '@playwright/test'

async function signInAs(page: Page, name: string) {
  await page.goto('/select-role')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

/**
 * Store-backed part of the demo journey on seeded data: recruitment. The engineer, reviewer and certificate steps run
 * on the API in engineer-journey.spec.ts. Each page moves from this spec to the API specs as it is migrated.
 */
test('recruiter → engineer flow on seeded data', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())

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
