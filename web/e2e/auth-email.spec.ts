import { expect, test } from '@playwright/test'

test('forgot password answers without revealing accounts; bad links explain themselves', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await page.getByLabel('Email').fill('nobody-here@example.com')
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText(/If an account exists for that address/)).toBeVisible()

  await page.goto('/reset-password?uid=MQ&token=bad-token')
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible()
  await page.getByLabel('New password', { exact: true }).fill('a-brand-new-passphrase')
  await page.getByLabel('Repeat the new password').fill('a-brand-new-passphrase')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText(/This reset link is invalid or has expired/)).toBeVisible()

  await page.goto('/verify-email?token=not-a-real-token')
  await expect(page.getByText(/This verification link is invalid or has expired/)).toBeVisible()
})

test('a new account sees the verification banner and can ask for another email', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Banner Engineer')
  await page.getByLabel('Email').fill(`banner-${Date.now()}@example.com`)
  await page.getByLabel('Password').fill('a-long-password-123')
  await page.getByText(/I agree that challenge results/).click()
  await page.getByRole('button', { name: /Create account/ }).click()
  await expect(page.getByText(/using the link we emailed you/)).toBeVisible()
  await page.getByRole('button', { name: 'Send again' }).click()
  await expect(page.getByRole('button', { name: 'Sent' })).toBeVisible()
})
