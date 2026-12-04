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

test('engineer finds a match, applies, fails then passes the quiz on the server clock', async ({ page }) => {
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
  await expect(page.getByRole('link', { name: /Enter challenge workspace/ })).toBeVisible()
})
