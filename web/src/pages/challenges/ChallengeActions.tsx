import { Link } from 'react-router-dom'
import { Bookmark, BookmarkCheck, FileQuestion, Lock, Pencil, RotateCcw, Share2, SquareTerminal } from 'lucide-react'
import { toast } from 'sonner'
import { useSavedIds, useToggleSaved, type ChallengeDetailOut } from '@/api/challenges'
import type { ApiUser } from '@/api/session'
import type { ApplicationStatus } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ApplicationBadge } from '@/components/shared/Pill'
import { ReportDialog } from '@/components/shared/ReportDialog'
import { ApplyDialog } from './ApplyDialog'

export function ChallengeActions({ challenge, user }: { challenge: ChallengeDetailOut; user: ApiUser }) {
  const savedIds = useSavedIds(true)
  const toggleSaved = useToggleSaved()
  const saved = (savedIds.data ?? []).includes(challenge.id)
  const state = challenge.my_state

  const share = async () => {
    const url = `${window.location.origin}/challenges/${challenge.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied to clipboard')
    } catch {
      toast.info(url)
    }
  }

  const onSave = () =>
    toggleSaved.mutate(
      { id: challenge.id, saved: !saved },
      { onSuccess: () => toast(saved ? 'Removed from saved' : 'Challenge saved'), onError: (e) => toast.error(e.message) },
    )

  let primary: React.ReactNode
  if (challenge.can_edit) {
    primary = (
      <Button asChild className="w-full" size="lg">
        <Link to={`/company/challenges/${challenge.id}/edit`}>
          <Pencil /> Edit challenge
        </Link>
      </Button>
    )
  } else if (!state) {
    primary = <p className="text-sm text-muted-foreground">Switch to an engineer account to apply, take the quiz and submit a solution.</p>
  } else {
    switch (state.stage) {
      case 'not-applied':
        primary = state.can_apply ? <ApplyDialog challenge={challenge} /> : <p className="text-sm text-muted-foreground">Applications are closed.</p>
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
                <RotateCcw /> Retake quiz ({state.attempts_remaining} left)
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
            <Lock className="mt-0.5 size-4 shrink-0" /> {state.retake_reason ?? 'No quiz attempts left.'}
          </div>
        )
        break
      default:
        primary = (
          <Button asChild className="w-full" size="lg">
            <Link to={`/workspace/${challenge.id}`}>
              <SquareTerminal /> Open challenge workspace
            </Link>
          </Button>
        )
    }
  }

  return (
    <Card className="gap-4 p-5">
      {state?.application_status && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Your status</span>
          <ApplicationBadge status={state.application_status as ApplicationStatus} />
        </div>
      )}
      {primary}
      {state && state.best_score !== null && (
        <p className="text-xs text-muted-foreground">
          Best quiz score: <span className="font-medium text-foreground">{state.best_score}%</span> · {state.attempts}/{challenge.quiz.max_attempts} attempts used
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={onSave} aria-pressed={saved} disabled={!user}>
          {saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />} {saved ? 'Saved' : 'Save'}
        </Button>
        <Button variant="outline" size="sm" onClick={share}>
          <Share2 /> Share
        </Button>
      </div>
      <div className="flex justify-end">
        <ReportDialog type="challenge" targetId={String(challenge.id)} targetLabel={challenge.title} apiTarget={{ targetType: 'challenge', targetId: String(challenge.id) }} />
      </div>
    </Card>
  )
}
