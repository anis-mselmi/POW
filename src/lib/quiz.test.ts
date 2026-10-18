import { describe, expect, it } from 'vitest'
import { quizById, quizzes } from '@/data/quizzes'
import { gradeQuiz, getRetakeStatus, isAnswerCorrect } from './quiz'
import type { QuizAnswers, QuizAttempt } from '@/types'

const react = quizById('quiz-react')!
const allCorrect = (): QuizAnswers => Object.fromEntries(react.questions.map((q) => [q.id, q.correct]))

const attempt = (passed: boolean): QuizAttempt => ({
  id: Math.random().toString(),
  quizId: react.id,
  challengeId: 'c',
  engineerId: 'e',
  answers: {},
  score: passed ? 100 : 0,
  correctCount: 0,
  total: 6,
  passed,
  timedOut: false,
  startedAt: '',
  completedAt: '',
})

describe('quiz banks', () => {
  it('ships 9 banks covering the required topics with mixed question types', () => {
    const topics = quizzes.map((q) => q.topic)
    for (const t of ['Java', 'Spring Boot', 'Python', 'React', 'TypeScript', 'SQL', 'Git', 'Machine Learning']) expect(topics).toContain(t)
    for (const q of quizzes) {
      expect(q.questions.length).toBeGreaterThanOrEqual(6)
      for (const question of q.questions) expect(question.correct.length).toBeGreaterThan(0)
    }
    const types = new Set(quizzes.flatMap((q) => q.questions.map((x) => x.type)))
    expect(types).toEqual(new Set(['single', 'multiple', 'code']))
  })
})

describe('isAnswerCorrect', () => {
  const multi = react.questions.find((q) => q.type === 'multiple')!
  it('requires exactly the correct set for multiple-select', () => {
    expect(isAnswerCorrect(multi, multi.correct)).toBe(true)
    expect(isAnswerCorrect(multi, [...multi.correct].reverse())).toBe(true)
    expect(isAnswerCorrect(multi, multi.correct.slice(0, 1))).toBe(false)
    expect(isAnswerCorrect(multi, [...multi.correct, 'z'])).toBe(false)
  })
  it('treats empty answers as incorrect', () => {
    expect(isAnswerCorrect(multi, [])).toBe(false)
    expect(isAnswerCorrect(multi, undefined)).toBe(false)
  })
})

describe('gradeQuiz', () => {
  it('scores 100% and passes with all correct answers', () => {
    const g = gradeQuiz(react, allCorrect())
    expect(g).toMatchObject({ score: 100, correctCount: 6, total: 6, passed: true })
  })
  it('fails below the passing score', () => {
    const answers = allCorrect()
    react.questions.slice(0, 2).forEach((q) => (answers[q.id] = ['zz']))
    const g = gradeQuiz(react, answers)
    expect(g.score).toBe(67)
    expect(g.passed).toBe(false)
  })
  it('passes exactly at the threshold boundary (5/6 = 83%)', () => {
    const answers = allCorrect()
    answers[react.questions[0].id] = []
    expect(gradeQuiz(react, answers).passed).toBe(true)
  })
})

describe('getRetakeStatus', () => {
  it('allows attempts until the maximum is used', () => {
    expect(getRetakeStatus(react, []).allowed).toBe(true)
    expect(getRetakeStatus(react, [attempt(false), attempt(false)])).toMatchObject({ allowed: true, remaining: 1 })
    expect(getRetakeStatus(react, [attempt(false), attempt(false), attempt(false)])).toMatchObject({ allowed: false, remaining: 0 })
  })
  it('blocks retakes after a pass', () => {
    expect(getRetakeStatus(react, [attempt(true)]).allowed).toBe(false)
  })
})
