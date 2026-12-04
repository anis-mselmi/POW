import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

interface FixtureQuestion {
  type: 'single' | 'multiple' | 'code'
  prompt: string
  options: { id: string; text: string }[]
  correct: string[]
}

const banks = JSON.parse(readFileSync(new URL('../../backend/quizzes/fixtures/quiz_banks.json', import.meta.url), 'utf-8')) as { id: string; questions: FixtureQuestion[] }[]
const springQuiz = banks.find((b) => b.id === 'quiz-spring')!

async function answerAll(page: Page, questions: FixtureQuestion[], correct: boolean) {
  for (const [i, q] of questions.entries()) {
    await expect(page.getByText(q.prompt, { exact: true })).toBeVisible()
    const options = page.getByRole(q.type === 'multiple' ? 'group' : 'radiogroup', { name: 'Answer options' })
    const ids = correct ? q.correct : [q.options.find((o) => !q.correct.includes(o.id))!.id]
    for (const id of ids) await options.getByText(q.options.find((o) => o.id === id)!.text, { exact: true }).click()
    if (i < questions.length - 1) await page.getByRole('button', { name: /Next/ }).click()
  }
  await page.getByRole('button', { name: /Submit answers/ }).click()
}

test('engineer applies, passes the quiz and submits; the reviewer accepts and approves a certificate', async ({ page }) => {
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
  await page.getByRole('link', { name: /Start Qualification Quiz/ }).click()

  await page.getByRole('main').getByRole('button', { name: 'Start quiz' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await answerAll(page, springQuiz.questions, false)
  await expect(page.getByRole('heading', { name: 'Not passed this time' })).toBeVisible()
  await expect(page.getByText(/Correct answers and explanations are shown once you pass/)).toBeVisible()
  await expect(page.getByText(/Explanation:/)).toHaveCount(0)

  await page.getByRole('link', { name: /Retake \(2 left\)/ }).click()
  await page.getByRole('main').getByRole('button', { name: 'Start quiz' }).click()
  await answerAll(page, springQuiz.questions, true)
  await expect(page.getByRole('heading', { name: 'Qualification passed' })).toBeVisible()
  await expect(page.getByText(/Explanation:/).first()).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Qualification passed' })).toBeVisible()
  await page.getByRole('link', { name: /Enter challenge workspace/ }).click()

  await expect(page.getByText('0% complete')).toBeVisible()
  await page.getByRole('button', { name: 'Reproduce the baseline with the k6 script' }).click()
  await expect(page.getByText('20% complete')).toBeVisible()
  await page.getByRole('link', { name: /Submit solution/ }).click()
  await page.getByLabel(/GitHub pull request URL/).fill('not-a-url')
  await page.getByLabel('Technical explanation').fill('Removed N+1 queries with a fetch join, added a composite index and cached hot readings in Redis.')
  await page.getByRole('button', { name: /Submit for review/ }).click()
  await expect(page.getByText(/Enter a GitHub pull request URL/)).toBeVisible()
  await page.getByLabel(/GitHub pull request URL/).fill('https://github.com/pow-demo/novagrid-readings-api/pull/3')
  await page.getByRole('button', { name: /Submit for review/ }).click()
  await page.getByRole('button', { name: 'Submit', exact: true }).click()

  await expect(page.getByText('Submitted', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/Submission locked while under review/)).toBeVisible()
  await page.reload()
  await expect(page.getByText('20% complete')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Status timeline' })).toBeVisible()

  await page.goto('/select-role')
  await page.getByRole('button', { name: /Rafael Costa/ }).click()
  await expect(page.getByText('Now viewing as Rafael Costa')).toBeVisible()
  await page.goto('/reviewer')
  const row = page.getByRole('row', { name: /Yasmine Ben Ali/ }).filter({ hasText: 'Optimize a Spring Boot REST API' })
  await row.getByRole('link', { name: 'Review' }).click()
  await expect(page.getByText('Best score 100%')).toBeVisible()
  await expect(page.getByLabel('AI draft')).toContainText('No draft for this submission')
  await page.getByRole('button', { name: /Start review/ }).click()
  for (const label of ['Technical correctness', 'Code quality', 'Problem solving', 'Communication']) {
    await page.getByRole('radiogroup', { name: label }).getByRole('radio', { name: '5' }).click()
  }
  await page.getByLabel('Written feedback').fill('Clear measurements, a clean fetch join and a well-argued cache TTL.')
  await page.getByText('Recommend this engineer for an interview').click()
  await page.getByRole('button', { name: /Accept contribution/ }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Accept contribution' }).click()
  await page.getByRole('button', { name: /Approve certificate issuance/ }).click()
  await expect(page.getByText(/Certificate POW-\d{4}-\d{4} issued/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'View certificate' })).toBeVisible()

  await page.goto('/select-role')
  await page.getByRole('button', { name: /Yasmine Ben Ali/ }).click()
  await expect(page.getByText('Now viewing as Yasmine Ben Ali')).toBeVisible()
  await page.goto('/certificates')
  const cert = page.locator('[data-slot="card"]').filter({ hasText: 'Optimize a Spring Boot REST API' })
  await cert.getByRole('link', { name: 'View certificate' }).click()
  await expect(page.getByRole('heading', { name: 'Verified contribution certificate' })).toBeVisible()
  await page.getByRole('link', { name: /Verification page/ }).click()
  await expect(page.getByText(/Valid certificate · verified by the POW server/)).toBeVisible()
  await expect(page.getByText(/Demo record from seeded data/)).toBeVisible()

  const url = new URL(page.url())
  url.searchParams.set('code', '0'.repeat(24))
  await page.goto(url.pathname + url.search)
  await expect(page.getByText(/verification code is missing or does not match/)).toBeVisible()
})
