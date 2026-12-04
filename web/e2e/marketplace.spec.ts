import { expect, test } from '@playwright/test'

test('engineer browses the marketplace from the API with rule-based match scores', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /Yasmine Ben Ali/ }).click()
  await expect(page).toHaveURL(/\/engineer$/)

  await page.goto('/challenges')
  await expect(page.getByText(/12 challenges/)).toBeVisible()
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

test('engineer opens a challenge from the matches list and applies', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: /Yasmine Ben Ali/ }).click()
  await expect(page).toHaveURL(/\/engineer$/)

  await page.goto('/challenges')
  await page.getByLabel('Search challenges').fill('Spring Boot')
  await page.getByRole('link', { name: 'Optimize a Spring Boot REST API' }).click()
  await expect(page.getByRole('heading', { name: 'Optimize a Spring Boot REST API' })).toBeVisible()
  await expect(page.getByRole('img', { name: /% match$/ })).toBeVisible()

  await page.getByRole('button', { name: /Apply to challenge/ }).click()
  await page.getByLabel('Why are you a good fit?').fill('I tuned JPA queries and Redis caching on a payments API last year.')
  await page.getByLabel(/I have read the scope/).check()
  await page.getByRole('button', { name: 'Submit application' }).click()
  await expect(page.getByRole('link', { name: /Start Qualification Quiz/ })).toBeVisible()

  await page.reload()
  await expect(page.getByText('Your status')).toBeVisible()
  await expect(page.getByRole('link', { name: /Start Qualification Quiz/ })).toBeVisible()
})
