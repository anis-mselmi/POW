import { expect, test } from '@playwright/test'

test('engineer updates weekly hours and theme; both persist', async ({ page }) => {
  await page.goto('/select-role')
  await page.getByRole('button', { name: /Lucas Moreau/ }).click()
  await expect(page.getByText('Now viewing as Lucas Moreau')).toBeVisible()

  await page.goto('/engineer/profile')
  await expect(page.getByText(/Skill levels · measured by quiz/)).toBeVisible()
  await page.getByLabel('Hours per week for challenges').fill('12')
  await page.getByRole('button', { name: /Save profile/ }).click()
  await expect(page.getByText('Profile saved')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Hours per week for challenges')).toHaveValue('12')

  await page.goto('/settings')
  await page.getByRole('radio', { name: 'Dark' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
})
