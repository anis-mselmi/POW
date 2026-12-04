import { expect, test, type Page } from '@playwright/test'

const TITLE = 'Build a real-time grid alerts panel'

async function signInAs(page: Page, name: string) {
  await page.goto('/select-role')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

test('company publishes a challenge that an engineer then finds in the marketplace', async ({ page }) => {
  await signInAs(page, 'Nadia Karimi')
  await expect(page).toHaveURL(/\/company$/)
  await expect(page.getByRole('heading', { name: 'Company dashboard' })).toBeVisible()

  await page.getByRole('link', { name: 'Create challenge' }).first().click()
  await page.getByRole('button', { name: /Fill with sample/ }).click()
  await page.getByRole('button', { name: /Publish challenge/ }).click()
  await expect(page).toHaveURL(/\/company\/challenges$/)
  const row = page.getByRole('row').filter({ hasText: TITLE })
  await expect(row).toContainText('Published')

  await signInAs(page, 'Yasmine Ben Ali')
  await page.goto('/challenges')
  await page.getByLabel('Search challenges').fill('grid alerts')
  await expect(page.getByRole('link', { name: TITLE })).toBeVisible()

  await signInAs(page, 'Nadia Karimi')
  await page.goto('/company/challenges')
  await page.getByRole('button', { name: `Actions for ${TITLE}` }).click()
  await page.getByRole('menuitem', { name: /Archive/ }).click()
  await expect(page.getByText('Challenge archived')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: TITLE })).toContainText('Archived')
})
