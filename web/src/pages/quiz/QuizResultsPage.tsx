import { Link, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeft, Check, CheckCircle2, Loader2, RotateCcw, SquareTerminal, X, XCircle } from 'lucide-react'
import { useChallenge } from '@/api/challenges'
import { useAttemptReview, useMyAttempts } from '@/api/quiz'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, PrototypeNotice } from '@/components/shared/Blocks'
import { MatchRing } from '@/components/shared/MatchScore'

export default function QuizResultsPage() {
  const id = Number(useParams().challengeId)
  const challengeQuery = useChallenge(id)
  const challenge = challengeQuery.data
  const state = challenge?.my_state
  const attempts = useMyAttempts(id, !!state?.applied)
  const submittedAttempts = (attempts.data ?? []).filter((a) => a.submitted_at !== null)
  const attempt = submittedAttempts.at(-1)
  const review = useAttemptReview(attempt?.id)

  if (challengeQuery.isPending || (state?.applied && attempts.isPending)) {
    return (
      <div className="grid min-h-[40vh] place-items-center" role="status" aria-label="Loading results">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!challenge || !state) return <EmptyState title="Results not found" />
  if (!attempt) {
    return <EmptyState title="No attempts yet" description="Take the qualification quiz to see results here." action={<Button asChild><Link to={`/quiz/${id}`}>Go to quiz</Link></Button>} />
  }
  const score = attempt.score ?? 0

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to={`/challenges/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {challenge.title}
      </Link>
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
        <Card className={cn('items-center gap-4 p-8 text-center', attempt.passed ? 'border-green-500/30' : 'border-amber-500/30')}>
          {attempt.passed ? <CheckCircle2 className="size-12 text-green-600" /> : <XCircle className="size-12 text-amber-500" />}
          <div>
            <h1 className="text-2xl font-semibold">{attempt.passed ? 'Qualification passed' : 'Not passed this time'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {challenge.quiz.topic} quiz · attempt {submittedAttempts.length} of {challenge.quiz.max_attempts} · {formatDateTime(attempt.submitted_at!)}
              {attempt.timed_out && ' · time limit reached'}
            </p>
          </div>
          <MatchRing score={score} size={88} label={`Score ${score}%`} />
          <p className="text-sm">
            {attempt.correct_count} of {attempt.total} correct · pass mark {challenge.quiz.passing_score}%
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {attempt.passed ? (
              <Button asChild size="lg">
                <Link to={`/workspace/${id}`}>
                  <SquareTerminal /> Enter challenge workspace
                </Link>
              </Button>
            ) : state.can_take_quiz ? (
              <Button asChild size="lg">
                <Link to={`/quiz/${id}`}>
                  <RotateCcw /> Retake ({state.attempts_remaining} left)
                </Link>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">{state.retake_reason}</p>
            )}
            <Button asChild variant="outline" size="lg">
              <Link to="/challenges">Browse other challenges</Link>
            </Button>
          </div>
          <PrototypeNotice className="text-left">A pass only unlocks this challenge’s workspace. It is not a professional certification and never counts as a hiring decision.</PrototypeNotice>
        </Card>
      </motion.div>

      <div>
        <h2 className="mb-3 text-sm font-semibold">Answer review</h2>
        {review.data && !review.data.final && (
          <p className="mb-3 text-sm text-muted-foreground">Correct answers and explanations are shown once you pass or have used every attempt, so a retake stays a fair test.</p>
        )}
        {review.isPending ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading answers" />
        ) : !review.data ? (
          <EmptyState title="Answer details unavailable" description={review.error?.message} />
        ) : (
          <div className="space-y-3">
            {review.data.questions.map((q, i) => (
              <Card key={q.id} className="gap-3 p-5">
                <div className="flex items-start gap-3">
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', q.answered_correctly ? 'bg-green-500/15 text-green-600' : 'bg-red-500/15 text-red-600')} aria-label={q.answered_correctly ? 'Correct' : 'Incorrect'}>
                    {q.answered_correctly ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">
                      {i + 1}. {q.prompt}
                    </div>
                    {q.code && <pre className="mt-2 overflow-x-auto rounded-md bg-navy p-3 font-mono text-xs text-slate-200">{q.code}</pre>}
                    <ul className="mt-3 space-y-1">
                      {q.options.map((o) => {
                        const isCorrect = q.correct_options?.includes(o.id) ?? false
                        const picked = q.selected.includes(o.id)
                        return (
                          <li
                            key={o.id}
                            className={cn(
                              'flex items-center gap-2 rounded-md px-2 py-1 text-sm',
                              isCorrect && 'bg-green-500/10 text-green-800 dark:text-green-300',
                              picked && q.correct_options && !isCorrect && 'bg-red-500/10 text-red-800 dark:text-red-300',
                            )}
                          >
                            {isCorrect ? <Check className="size-3.5" /> : picked && q.correct_options ? <X className="size-3.5" /> : <span className="size-3.5" />}
                            {o.text}
                            {picked && <span className="ml-auto text-[11px] opacity-70">your answer</span>}
                          </li>
                        )
                      })}
                    </ul>
                    {q.explanation && (
                      <p className="mt-3 rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Explanation: </span>
                        {q.explanation}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
