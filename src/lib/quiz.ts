import type { QualificationQuiz, Question, QuizAnswers, QuizAttempt } from '@/types'

export function isAnswerCorrect(question: Question, selected: string[] | undefined): boolean {
  if (!selected || selected.length === 0) return false
  if (selected.length !== question.correct.length) return false
  const expected = new Set(question.correct)
  return selected.every((s) => expected.has(s))
}

export interface QuizGrade {
  score: number
  correctCount: number
  total: number
  passed: boolean
  results: { questionId: string; correct: boolean }[]
}

export function gradeQuiz(quiz: QualificationQuiz, answers: QuizAnswers): QuizGrade {
  const results = quiz.questions.map((q) => ({ questionId: q.id, correct: isAnswerCorrect(q, answers[q.id]) }))
  const correctCount = results.filter((r) => r.correct).length
  const total = quiz.questions.length
  const score = total === 0 ? 0 : Math.round((correctCount / total) * 100)
  return { score, correctCount, total, passed: score >= quiz.passingScore, results }
}

export interface RetakeStatus {
  allowed: boolean
  used: number
  remaining: number
  reason?: string
}

export function getRetakeStatus(quiz: QualificationQuiz, attempts: QuizAttempt[]): RetakeStatus {
  const used = attempts.length
  const remaining = Math.max(0, quiz.maxAttempts - used)
  if (attempts.some((a) => a.passed)) {
    return { allowed: false, used, remaining, reason: 'You already passed this qualification.' }
  }
  if (remaining === 0) {
    return { allowed: false, used, remaining, reason: `All ${quiz.maxAttempts} attempts have been used for this challenge.` }
  }
  return { allowed: true, used, remaining }
}
