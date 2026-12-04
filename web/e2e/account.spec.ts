import { expect, test } from '@playwright/test'

test('a new engineer registers, gets matches, applies, sees the notification and their portfolio', async ({ page }) => {
  const email = `new-engineer-${Date.now()}@example.com`
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Nour Engineer')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('a-long-password-123')
  await page.getByText(/I agree that challenge results/).click()
  await page.getByRole('button', { name: /Create account/ }).click()
  await expect(page).toHaveURL(/\/engineer\/profile$/)

  await page.goto('/challenges')
  await expect(page.getByText(/Add the hours you can give each week/)).toBeVisible()
  await page.goto('/engineer/profile')
  await page.getByLabel('Hours per week for challenges').fill('15')
  await page.getByRole('button', { name: /Save profile/ }).click()
  await expect(page.getByText('Profile saved')).toBeVisible()

  await page.goto('/challenges')
  await expect(page.getByText(/ranked by match score/)).toBeVisible()
  await page.getByLabel('Search challenges').fill('PostgreSQL reporting')
  await page.getByRole('link', { name: 'Improve a PostgreSQL reporting query' }).click()
  await page.getByRole('button', { name: /Apply to challenge/ }).click()
  await page.getByLabel('Why are you a good fit?').fill('I rewrote correlated subqueries as window functions on a 20M-row ledger.')
  await page.getByLabel(/I have read the scope/).check()
  await page.getByRole('button', { name: 'Submit application' }).click()
  await expect(page.getByRole('link', { name: /Start Qualification Quiz/ })).toBeVisible()

  await page.goto('/engineer')
  await expect(page.getByRole('heading', { name: 'Welcome back, Nour' })).toBeVisible()
  await expect(page.locator('#quizzes').getByText('Improve a PostgreSQL reporting query')).toBeVisible()
  await expect(page.getByRole('button', { name: /Notifications, [1-9]\d* unread/ })).toBeVisible()
  await page.goto('/notifications')
  await expect(page.getByText('Application submitted')).toBeVisible()
  await page.getByRole('button', { name: /Mark all as read/ }).click()
  await expect(page.getByRole('button', { name: 'Notifications, 0 unread' })).toBeVisible()

  await page.goto('/engineer')
  await page.getByRole('link', { name: 'View portfolio' }).click()
  await expect(page.getByRole('heading', { name: 'Nour Engineer' })).toBeVisible()
  await expect(page.getByText('No certificates yet')).toBeVisible()
})
