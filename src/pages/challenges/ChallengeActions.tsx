import { Link } from 'react-router-dom'
import { Award, Bookmark, BookmarkCheck, Building2, FileQuestion, Lock, Pencil, RotateCcw, Share2, SquareTerminal } from 'lucide-react'
import { toast } from 'sonner'
import type { Challenge, User } from '@/types'
import { useAppStore } from '@/store/app-store'
import { useChallengeState } from '@/hooks/use-session'
import { quizById } from '@/data/quizzes'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ApplicationBadge, SubmissionBadge } from '@/components/shared/Pill'
import { ReportDialog } from '@/components/shared/ReportDialog'
import { ApplyDialog } from './ApplyDialog'

export function ChallengeActions({ challenge, user }: { challenge: Challenge; user: User }) {
  const savedList = useAppStore((s) => s.saved[user.id])
  const toggleSaved = useAppStore((s) => s.toggleSaved)
  const certificate = useAppStore((s) => s.certificates.find((c) => c.challengeId === challenge.id && c.engineerId === user.engineerId))
  const state = useChallengeState(challenge, user.engineerId)
  const quiz = quizById(challenge.quizId)
  const saved = (savedList ?? []).includes(challenge.id)

  const share = async () => {
    const url = `${window.location.origin}/challenges/${challenge.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied to clipboard')
    } catch {
      toast.info(url)
    }
  }

  const secondary = (
    <div className="grid grid-cols-3 gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => toast(toggleSaved(challenge.id) ? 'Challenge saved' : 'Removed from saved')}
        aria-pressed={saved}
      >
        {saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />} {saved ? 'Saved' : 'Save'}
      </Button>
      <Button variant="outline" size="sm" onClick={share}>
        <Share2 /> Share
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link to={`/companies/${challenge.companyId}`}>
          <Building2 /> Company
        </Link>
      </Button>
    </div>
  )

  let primary: React.ReactNode = null
  if (user.role === 'company' && user.companyId === challenge.companyId) {
    primary = (
      <Button asChild className="w-full" size="lg">
        <Link to={`/company/challenges/${challenge.id}/edit`}>
          <Pencil /> Edit challenge
        </Link>
      </Button>
    )
  } else if (user.role !== 'engineer') {
    primary = <p className="text-sm text-muted-foreground">Switch to an engineer account to apply, take the quiz and submit a solution.</p>
  } else if (state) {
    switch (state.stage) {
      case 'not-applied':
        primary = state.isOpen ? <ApplyDialog challenge={challenge} /> : <p className="text-sm text-muted-foreground">Applications are closed.</p>
        break
      case 'applied':
        primary = (
          <Button asChild className="w-full" size="lg">
            <Link to={`/quiz/${challenge.id}`}>
              <FileQuestion /> Start Qualification Quiz
            </Link>
          </Button>
        )
        break
      case 'quiz-failed':
        primary = (
          <div className="space-y-2">
            <Button asChild className="w-full" size="lg">
              <Link to={`/quiz/${challenge.id}`}>
                <RotateCcw /> Retake quiz ({state.retake.remaining} left)
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="w-full">
              <Link to={`/quiz/${challenge.id}/results`}>View last result</Link>
            </Button>
          </div>
        )
        break
      case 'locked-out':
        primary = (
          <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            <Lock className="mt-0.5 size-4 shrink-0" /> {state.retake.reason}
          </div>
        )
        break
      default:
        primary = (
          <div className="space-y-2">
            <Button asChild className="w-full" size="lg">
              <Link to={`/workspace/${challenge.id}`}>
                <SquareTerminal /> Open challenge workspace
              </Link>
            </Button>
            {certificate && (
              <Button asChild variant="outline" className="w-full">
                <Link to={`/certificates/${certificate.id}`}>
                  <Award /> View certificate
                </Link>
              </Button>
            )}
          </div>
        )
    }
  }

  return (
    <Card className="gap-4 p-5">
      {state && user.role === 'engineer' && (state.application || state.submission) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Your status</span>
          {state.submission && state.passed ? <SubmissionBadge status={state.submission.status} /> : state.application && <ApplicationBadge status={state.application.status} />}
        </div>
      )}
      {primary}
      {state && state.bestAttempt && (
        <p className="text-xs text-muted-foreground">
          Best quiz score: <span className="font-medium text-foreground">{state.bestAttempt.score}%</span> · {state.attempts.length}/{quiz?.maxAttempts} attempts used
        </p>
      )}
      {secondary}
      <div className="flex justify-end">
        <ReportDialog type="challenge" targetId={challenge.id} targetLabel={challenge.title} />
      </div>
    </Card>
  )
}
