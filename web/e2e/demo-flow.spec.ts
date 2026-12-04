import { expect, test, type Page } from '@playwright/test'
import { quizzes } from '../src/data/quizzes'

const reactQuiz = quizzes.find((q) => q.id === 'quiz-react')!
const TITLE = 'Build a real-time grid alerts panel'

async function switchTo(page: Page, name: string) {
  await page.getByRole('button', { name: 'Switch demo account' }).click()
  await page.getByRole('menuitem', { name: new RegExp(name) }).click()
  await expect(page.getByText(`Now viewing as ${name}`)).toBeVisible()
}

test('critical company → engineer → reviewer → recruiter → engineer flow', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())

  // 1. Company demo account
  await page.goto('/select-role')
  await page.getByRole('button', { name: /Nadia Karimi/ }).click()
  await expect(page).toHaveURL(/\/company$/)

  // 2–3. Create & publish a hiring challenge
  await page.getByRole('link', { name: 'Create challenge' }).first().click()
  await page.getByRole('button', { name: /Fill with sample/ }).click()
  await page.getByRole('button', { name: /Publish challenge/ }).click()
  await expect(page).toHaveURL(/\/company\/challenges$/)
  await expect(page.getByRole('link', { name: TITLE })).toBeVisible()
  const challengeUrl = (await page.getByRole('link', { name: TITLE }).first().getAttribute('href'))!

  // 4–5. Engineer opens the challenge. Finding it in the marketplace is covered by marketplace.spec.ts (API);
  // this flow still creates the challenge in the browser store until the company pages move to the API.
  await switchTo(page, 'Yasmine Ben Ali')
  await page.goto(challengeUrl)

  // 6. Apply
  await page.getByRole('button', { name: /Apply to challenge/ }).click()
  await page.getByLabel('Why are you a good fit?').fill('I build real-time React dashboards and care deeply about accessibility.')
  await page.getByLabel(/I have read the scope/).check()
  await page.getByRole('button', { name: 'Submit application' }).click()

  // 7–8. Qualification quiz
  await page.getByRole('link', { name: /Start Qualification Quiz/ }).click()
  await page.getByRole('main').getByRole('button', { name: 'Start quiz' }).click()
  for (const [i, q] of reactQuiz.questions.entries()) {
    await expect(page.getByText(q.prompt, { exact: true })).toBeVisible()
    const options = page.getByRole(q.type === 'multiple' ? 'group' : 'radiogroup', { name: 'Answer options' })
    for (const id of q.correct) await options.getByText(q.options.find((o) => o.id === id)!.text, { exact: true }).click()
    if (i < reactQuiz.questions.length - 1) await page.getByRole('button', { name: /Next/ }).click()
  }
  await page.getByRole('button', { name: /Submit answers/ }).click()
  await expect(page.getByRole('heading', { name: 'Qualification passed' })).toBeVisible()

  // 9–10. Workspace + submission
  await page.getByRole('link', { name: /Enter challenge workspace/ }).click()
  await page.getByRole('button', { name: 'Connect to the mock WebSocket feed' }).click()
  await page.getByRole('link', { name: /Submit solution/ }).click()
  await page.getByLabel(/GitHub pull request URL/).fill('not-a-url')
  await page.getByLabel('Technical explanation').fill('Subscribed with a reconnecting hook, grouped alerts with a memoised selector and virtualised the list for 500+ alerts/min.')
  await page.getByRole('button', { name: /Submit for review/ }).click()
  await expect(page.getByText(/Enter a GitHub pull request URL/)).toBeVisible()
  await page.getByLabel(/GitHub pull request URL/).fill('https://github.com/pow-demo/novagrid-alerts-panel/pull/3')
  await page.getByRole('button', { name: /Submit for review/ }).click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(page.getByText('Submitted', { exact: true }).first()).toBeVisible()

  // 11–15. Reviewer evaluates, accepts and approves the certificate
  await switchTo(page, 'Rafael Costa')
  const row = page.getByRole('row', { name: /Yasmine Ben Ali/ }).filter({ hasText: TITLE })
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

  // 16–18. Engineer views certificate and verification page
  await switchTo(page, 'Yasmine Ben Ali')
  await page.goto(`/certificates/${certId}`)
  await expect(page.getByRole('heading', { name: 'Verified contribution certificate' })).toBeVisible()
  await page.getByRole('link', { name: /Verification page/ }).click()
  await expect(page.getByText(/Record found/)).toBeVisible()
  await expect(page.getByText(TITLE).first()).toBeVisible()
  await expect(page.getByText(/Prototype verification simulation/)).toBeVisible()

  // 19–21. Recruiter shortlists and invites
  await page.goto('/recruiter/pipeline')
  await page.getByRole('button', { name: /Continue as Leila Mansour/ }).click()
  const completed = page.getByRole('region', { name: 'Challenge Completed' })
  const card = completed.locator('[draggable="true"]').filter({ hasText: 'Yasmine Ben Ali' })
  await card.getByRole('button', { name: 'Shortlist' }).click()
  const shortlisted = page.getByRole('region', { name: 'Shortlisted' }).locator('[draggable="true"]').filter({ hasText: 'Yasmine Ben Ali' })
  await shortlisted.getByRole('button', { name: /Invite to interview/ }).click()
  await page.getByRole('button', { name: /Send invitation/ }).click()
  await expect(page.getByText('Interview invitation sent')).toBeVisible()

  // 22–24. Engineer accepts the invitation and sees updated status
  await switchTo(page, 'Yasmine Ben Ali')
  await page.getByRole('link', { name: 'Recruitment', exact: true }).click()
  const invite = page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).filter({ has: page.getByRole('button', { name: /Accept invitation/ }) })
  await invite.getByRole('button', { name: /Accept invitation/ }).click()
  await expect(page.getByText('Your recruitment status moved to Interview.')).toBeVisible()
  const progress = page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).filter({ hasText: 'Frontend Engineer' }).last()
  await expect(progress.getByText('Interview', { exact: true }).first()).toBeVisible()

  // Persistence across reload
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Invitations & recruitment progress' })).toBeVisible()
  await expect(page.locator('[data-slot="card"]').filter({ hasText: 'NovaGrid Systems' }).getByText('Accepted', { exact: true }).first()).toBeVisible()
})
