import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Clock, FileQuestion, Lock, Play, Send } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeState, useCurrentEngineer } from '@/hooks/use-session'
import { quizById } from '@/data/quizzes'
import type { Question, QuizAnswers } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { EmptyState, PrototypeNotice } from '@/components/shared/Blocks'

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

function QuestionView({ q, selected, onChange }: { q: Question; selected: string[]; onChange: (v: string[]) => void }) {
  const multi = q.type === 'multiple'
  return (
    <fieldset>
      <legend className="text-lg font-medium leading-snug">{q.prompt}</legend>
      {multi && <p className="mt-1 text-sm text-muted-foreground">Select all that apply.</p>}
      {q.code && (
        <pre className="mt-4 overflow-x-auto rounded-lg border bg-navy p-4 font-mono text-[13px] leading-relaxed text-slate-200">
          <code>{q.code}</code>
        </pre>
      )}
      <div className="mt-5 grid gap-2" role={multi ? 'group' : 'radiogroup'} aria-label="Answer options">
        {q.options.map((o, i) => {
          const active = selected.includes(o.id)
          return (
            <button
              key={o.id}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={active}
              onClick={() => onChange(multi ? (active ? selected.filter((x) => x !== o.id) : [...selected, o.id]) : [o.id])}
              className={cn(
                'flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-all',
                active ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-foreground/20 hover:bg-accent/50',
              )}
            >
              <span
                className={cn(
                  'grid size-6 shrink-0 place-items-center border text-xs font-medium',
                  multi ? 'rounded-md' : 'rounded-full',
                  active ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
                )}
              >
                {active ? <Check className="size-3.5" /> : String.fromCharCode(65 + i)}
              </span>
              <span className={q.type === 'code' ? 'font-mono' : ''}>{o.text}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

export default function QuizPage() {
  const { challengeId } = useParams()
  const challenge = useAppStore((s) => s.challenges.find((c) => c.id === challengeId))
  const submitAttempt = useAppStore((s) => s.submitQuizAttempt)
  const engineer = useCurrentEngineer()
  const state = useChallengeState(challenge, engineer?.id)
  const quiz = challenge ? quizById(challenge.quizId) : undefined
  const navigate = useNavigate()

  const [startedAt, setStartedAt] = useState<string>()
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [index, setIndex] = useState(0)
  const [remaining, setRemaining] = useState(quiz?.timeLimitSec ?? 0)
  const [confirm, setConfirm] = useState(false)
  const submitted = useRef(false)

  const finish = useCallback(
    (timedOut: boolean) => {
      if (!challenge || !startedAt || submitted.current) return
      submitted.current = true
      const res = submitAttempt(challenge.id, answers, startedAt, timedOut)
      if (!res.ok) {
        toast.error(res.error)
        submitted.current = false
        return
      }
      if (timedOut) toast.warning('Time is up — your answers were submitted automatically.')
      navigate(`/quiz/${challenge.id}/results`, { replace: true })
    },
    [answers, challenge, navigate, startedAt, submitAttempt],
  )

  useEffect(() => {
    if (!startedAt || !quiz) return
    const t = window.setInterval(() => {
      const left = quiz.timeLimitSec - Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
      setRemaining(Math.max(0, left))
    }, 250)
    return () => window.clearInterval(t)
  }, [startedAt, quiz])

  useEffect(() => {
    if (startedAt && remaining === 0) finish(true)
  }, [remaining, startedAt, finish])

  if (!challenge || !quiz || !state) return <EmptyState title="Quiz not found" />

  if (!state.application) {
    return (
      <EmptyState
        icon={Lock}
        title="Apply first"
        description="The qualification quiz unlocks after you apply to this challenge."
        action={<Button asChild><Link to={`/challenges/${challenge.id}`}>Go to challenge</Link></Button>}
      />
    )
  }

  if (!startedAt && !state.retake.allowed) {
    return (
      <EmptyState
        icon={state.passed ? Check : Lock}
        title={state.passed ? 'Qualification already passed' : 'No attempts remaining'}
        description={state.retake.reason}
        action={
          <div className="flex gap-2">
            <Button asChild variant="outline"><Link to={`/quiz/${challenge.id}/results`}>View results</Link></Button>
            {state.passed && <Button asChild><Link to={`/workspace/${challenge.id}`}>Open workspace</Link></Button>}
          </div>
        }
      />
    )
  }

  if (!startedAt) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link to={`/challenges/${challenge.id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {challenge.title}
        </Link>
        <Card className="gap-6 p-8">
          <div className="flex items-center gap-3">
            <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
              <FileQuestion className="size-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">{quiz.title}</h1>
              <p className="text-sm text-muted-foreground">{quiz.description}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Questions', quiz.questions.length],
              ['Time limit', `${Math.round(quiz.timeLimitSec / 60)} min`],
              ['Pass mark', `${quiz.passingScore}%`],
              ['Attempts left', `${state.retake.remaining} of ${quiz.maxAttempts}`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-0.5 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>• Mix of multiple-choice, multiple-select and code-reading questions.</li>
            <li>• The timer starts when you click Start. Answers submit automatically when time runs out.</li>
            <li>• Passing unlocks the challenge workspace. Explanations are shown after you submit.</li>
          </ul>
          <PrototypeNotice>Simulated prototype assessment — results are not a validated professional certification.</PrototypeNotice>
          <Button size="lg" onClick={() => { setStartedAt(new Date().toISOString()); setRemaining(quiz.timeLimitSec) }}>
            <Play /> Start quiz
          </Button>
        </Card>
      </div>
    )
  }

  const q = quiz.questions[index]
  const answered = quiz.questions.filter((x) => (answers[x.id] ?? []).length > 0).length
  const unanswered = quiz.questions.length - answered
  const low = remaining <= 60

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{quiz.title}</div>
          <div className="text-xs text-muted-foreground">{challenge.title}</div>
        </div>
        <div className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-sm tabular-nums', low && 'border-red-500/40 bg-red-500/10 text-red-600')} role="timer" aria-live={low ? 'polite' : 'off'}>
          <Clock className="size-4" /> {fmt(remaining)}
        </div>
      </div>
      <Progress value={(answered / quiz.questions.length) * 100} className="mb-2 h-1.5" />
      <div className="mb-6 flex items-center justify-between text-xs text-muted-foreground">
        <span>Question {index + 1} of {quiz.questions.length}</span>
        <span>{answered} answered</span>
      </div>

      <nav className="mb-6 flex flex-wrap gap-1.5" aria-label="Question navigation">
        {quiz.questions.map((x, i) => {
          const done = (answers[x.id] ?? []).length > 0
          return (
            <button
              key={x.id}
              onClick={() => setIndex(i)}
              aria-current={i === index ? 'step' : undefined}
              aria-label={`Question ${i + 1}${done ? ', answered' : ''}`}
              className={cn(
                'size-9 rounded-md border text-sm font-medium transition-colors',
                i === index ? 'border-primary bg-primary text-primary-foreground' : done ? 'border-primary/30 bg-primary/10 text-primary' : 'hover:bg-accent',
              )}
            >
              {i + 1}
            </button>
          )
        })}
      </nav>

      <Card className="p-6 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div key={q.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {q.type === 'single' ? 'Multiple choice' : q.type === 'multiple' ? 'Multiple select' : 'Code reading'}
            </div>
            <QuestionView q={q} selected={answers[q.id] ?? []} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          </motion.div>
        </AnimatePresence>
      </Card>

      <div className="mt-6 flex items-center justify-between">
        <Button variant="outline" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          <ArrowLeft /> Previous
        </Button>
        {index < quiz.questions.length - 1 ? (
          <Button onClick={() => setIndex((i) => i + 1)}>
            Next <ArrowRight />
          </Button>
        ) : (
          <Button onClick={() => (unanswered > 0 ? setConfirm(true) : finish(false))}>
            <Send /> Submit answers
          </Button>
        )}
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-500" /> {unanswered} question{unanswered === 1 ? '' : 's'} unanswered
            </AlertDialogTitle>
            <AlertDialogDescription>Unanswered questions count as incorrect. This uses one of your {quiz.maxAttempts} attempts.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep answering</AlertDialogCancel>
            <AlertDialogAction onClick={() => finish(false)}>Submit anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
