import { expect, test } from '@playwright/test'

test('engineer sees connection status from the API and callback errors as messages', async ({ page }) => {
  await page.goto('/select-role')
  await page.getByRole('button', { name: /Lucas Moreau/ }).click()
  await expect(page.getByText('Now viewing as Lucas Moreau')).toBeVisible()

  await page.goto('/integrations')
  await expect(page.getByRole('heading', { name: 'Connected accounts' })).toBeVisible()
  for (const name of ['GitHub', 'Figma', 'LinkedIn']) {
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('Demo mode', { exact: true })).toHaveCount(3)
  await expect(page.getByText(/Tokens are stored encrypted/)).toBeVisible()

  await page.getByRole('button', { name: 'Connect (demo)' }).first().click()
  await expect(page.getByText('Connected (demo)')).toBeVisible()
  await expect(page.getByText('Lucas Moreau (demo)')).toBeVisible()
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('Connected (demo)')).toHaveCount(0)

  await page.goto('/integrations?error=provider_unconfigured&provider=github')
  await expect(page.getByText('This connection is not configured on this server yet.')).toBeVisible()
  await expect(page).toHaveURL(/\/integrations$/)
})
