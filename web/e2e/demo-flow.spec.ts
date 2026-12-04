import { expect, test, type Page } from '@playwright/test'

const TITLE = 'Fix a React authentication flow'

async function signInAs(page: Page, name: string) {
  await page.goto('/select-role')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

/**
 * Store-backed part of the demo journey: review → certificate → recruitment, on Mei Lin's seeded submission.
 * The engineer side up to the application runs on the API in marketplace.spec.ts. Each page moves from this
 * spec to the API specs as it is migrated (Phase 7).
 */
test('reviewer → certificate → recruiter → engineer flow on a seeded submission', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())

  // Reviewer evaluates, accepts and approves the certificate
  await signInAs(page, 'Rafael Costa')
  await page.goto('/reviewer')
  const row = page.getByRole('row', { name: /Mei Lin/ }).filter({ hasText: TITLE })
  await row.getByRole('link', { name: 'Review' }).click()
  await page.getByRole('button', { name: /Start review/ }).click()
  for (const label of ['Technical correctness', 'Code quality', 'Problem solving', 'Communication']) {
    await page.getByRole('radiogroup', { name: label }).getByRole('radio', { name: '5' }).click()
  }
  await page.getByLabel('Written feedback').fill('Clean architecture, solid tests and a very clear PR description.')
  await page.getByText('Recommend this engineer for an interview').click()
  await page.getByRole('button', { name: /Accept contribution/ }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Accept contribution' }).click()
  await page.getByRole('button', { name: /Approve certificate issuance/ }).click()
  await expect(page.getByText(/Certificate POW-2026-\d{4} issued/)).toBeVisible()
  const certId = (await page.getByText(/^POW-2026-\d{4}$/).first().textContent())!.trim()

  // Engineer views the certificate and the verification page
  await signInAs(page, 'Mei Lin')
  await page.goto(`/certificates/${certId}`)
  await expect(page.getByRole('heading', { name: 'Verified contribution certificate' })).toBeVisible()
  await page.getByRole('link', { name: /Verification page/ }).click()
  await expect(page.getByText(/Record found/)).toBeVisible()
  await expect(page.getByText(TITLE).first()).toBeVisible()

  // Recruiter shortlists and invites
  await signInAs(page, 'Leila Mansour')
  await page.goto('/recruiter/pipeline')
  const completed = page.getByRole('region', { name: 'Challenge Completed' })
  const card = completed.locator('[draggable="true"]').filter({ hasText: 'Mei Lin' })
  await card.getByRole('button', { name: 'Shortlist' }).click()
  const shortlisted = page.getByRole('region', { name: 'Shortlisted' }).locator('[draggable="true"]').filter({ hasText: 'Mei Lin' })
  await shortlisted.getByRole('button', { name: /Invite to interview/ }).click()
  await page.getByRole('button', { name: /Send invitation/ }).click()
  await expect(page.getByText('Interview invitation sent')).toBeVisible()

  // Engineer accepts the invitation and sees the updated status
  await signInAs(page, 'Mei Lin')
  await page.goto('/recruitment')
  const invite = page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).filter({ has: page.getByRole('button', { name: /Accept invitation/ }) })
  await invite.getByRole('button', { name: /Accept invitation/ }).click()
  await expect(page.getByText('Your recruitment status moved to Interview.')).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Invitations & recruitment progress' })).toBeVisible()
  await expect(page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).getByText('Accepted', { exact: true }).first()).toBeVisible()
})
