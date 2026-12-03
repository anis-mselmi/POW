import { Link, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeft, Check, CheckCircle2, RotateCcw, SquareTerminal, X, XCircle } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useChallengeState, useCurrentEngineer } from '@/hooks/use-session'
import { quizById } from '@/data/quizzes'
import { isAnswerCorrect } from '@/lib/quiz'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, PrototypeNotice } from '@/components/shared/Blocks'
import { MatchRing } from '@/components/shared/MatchScore'

export default function QuizResultsPage() {
  const { challengeId } = useParams()
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === challengeId))
  const engineer = useCurrentEngineer()
  const state = useChallengeState(challenge, engineer?.id)
  const quiz = challenge ? quizById(challenge.quizId) : undefined

  if (!challenge || !quiz || !state) return <EmptyState title="Results not found" />
  const attempt = state.attempts[state.attempts.length - 1]
  if (!attempt) {
    return <EmptyState title="No attempts yet" description="Take the qualification quiz to see results here." action={<Button asChild><Link to={`/quiz/${challenge.id}`}>Go to quiz</Link></Button>} />
  }
  const hasAnswers = Object.keys(attempt.answers).length > 0

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to={`/challenges/${challenge.id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {challenge.title}
      </Link>
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
        <Card className={cn('items-center gap-4 p-8 text-center', attempt.passed ? 'border-green-500/30' : 'border-amber-500/30')}>
          {attempt.passed ? <CheckCircle2 className="size-12 text-green-600" /> : <XCircle className="size-12 text-amber-500" />}
          <div>
            <h1 className="text-2xl font-semibold">{attempt.passed ? 'Qualification passed' : 'Not passed this time'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {quiz.title} · attempt {state.attempts.length} of {quiz.maxAttempts} · {formatDateTime(attempt.completedAt)}
              {attempt.timedOut && ' · auto-submitted at time limit'}
            </p>
          </div>
          <MatchRing score={attempt.score} size={88} label={`Score ${attempt.score}%`} />
          <p className="text-sm">
            {attempt.correctCount} of {attempt.total} correct · pass mark {quiz.passingScore}%
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {attempt.passed ? (
              <Button asChild size="lg">
                <Link to={`/workspace/${challenge.id}`}>
                  <SquareTerminal /> Enter challenge workspace
                </Link>
              </Button>
            ) : state.retake.allowed ? (
              <Button asChild size="lg">
                <Link to={`/quiz/${challenge.id}`}>
                  <RotateCcw /> Retake ({state.retake.remaining} left)
                </Link>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">{state.retake.reason}</p>
            )}
            <Button asChild variant="outline" size="lg">
              <Link to="/challenges">Browse other challenges</Link>
            </Button>
          </div>
          <PrototypeNotice className="text-left">
            Simulated prototype assessment. A pass only unlocks this challenge’s workspace — it is not a validated professional certification and never counts as a hiring decision.
          </PrototypeNotice>
        </Card>
      </motion.div>

      <div>
        <h2 className="mb-3 text-sm font-semibold">Answer review</h2>
        {!hasAnswers ? (
          <EmptyState title="Answer details unavailable" description="This attempt was part of the seeded demo data, so individual answers were not recorded." />
        ) : (
          <div className="space-y-3">
            {quiz.questions.map((q, i) => {
              const selected = attempt.answers[q.id] ?? []
              const correct = isAnswerCorrect(q, selected)
              return (
                <Card key={q.id} className="gap-3 p-5">
                  <div className="flex items-start gap-3">
                    <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', correct ? 'bg-green-500/15 text-green-600' : 'bg-red-500/15 text-red-600')}>
                      {correct ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">
                        {i + 1}. {q.prompt}
                      </div>
                      {q.code && <pre className="mt-2 overflow-x-auto rounded-md bg-navy p-3 font-mono text-xs text-slate-200">{q.code}</pre>}
                      <ul className="mt-3 space-y-1">
                        {q.options.map((o) => {
                          const isCorrect = q.correct.includes(o.id)
                          const picked = selected.includes(o.id)
                          return (
                            <li
                              key={o.id}
                              className={cn(
                                'flex items-center gap-2 rounded-md px-2 py-1 text-sm',
                                isCorrect && 'bg-green-500/10 text-green-800 dark:text-green-300',
                                picked && !isCorrect && 'bg-red-500/10 text-red-800 dark:text-red-300',
                              )}
                            >
                              {isCorrect ? <Check className="size-3.5" /> : picked ? <X className="size-3.5" /> : <span className="size-3.5" />}
                              {o.text}
                              {picked && <span className="ml-auto text-[11px] opacity-70">your answer</span>}
                            </li>
                          )
                        })}
                      </ul>
                      <p className="mt-3 rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Explanation: </span>
                        {q.explanation}
                      </p>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
