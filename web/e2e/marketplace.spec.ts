import { expect, test } from '@playwright/test'

test('engineer browses the marketplace from the API with rule-based match scores', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /Yasmine Ben Ali/ }).click()
  await expect(page).toHaveURL(/\/engineer$/)

  await page.goto('/challenges')
  await expect(page.getByText(/^\d+ challenges/)).toBeVisible()
  await expect(page.getByText(/ranked by match score/)).toBeVisible()
  await expect(page.getByText('Relevance, not a hiring prediction.')).toBeVisible()
  const firstCard = page.locator('[data-slot="card"]').first()
  await expect(firstCard.getByRole('img', { name: /% match$/ })).toBeVisible()
  await expect(firstCard.getByText('rules', { exact: true })).toBeVisible()

  await page.getByLabel('Search challenges').fill('docker')
  await expect(page.getByText(/^1 challenge\b/)).toBeVisible()
  const docker = page.locator('[data-slot="card"]').filter({ hasText: 'Debug a Docker deployment' })
  await docker.getByRole('button', { name: 'Save challenge' }).click()
  await expect(docker.getByRole('button', { name: 'Remove from saved' })).toBeVisible()

  await page.reload()
  await page.getByRole('switch', { name: /Saved/ }).click()
  await expect(page.locator('[data-slot="card"]').filter({ hasText: 'Debug a Docker deployment' })).toBeVisible()
})
