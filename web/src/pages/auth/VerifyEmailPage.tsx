import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { useVerifyEmail } from '@/api/account-email'
import { AuthFrame } from './AuthFrame'

export default function VerifyEmailPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const verify = useVerifyEmail()
  const sent = useRef(false)

  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    verify.mutate(token)
  }, [token, verify])

  return (
    <AuthFrame title="Confirm your email">
      <Card className="gap-4 p-6" role="status">
        {!token ? (
          <p className="text-sm">This link is incomplete. Sign in and ask for a new verification email.</p>
        ) : verify.isSuccess ? (
          <p className="text-sm">
            <span className="font-medium">{verify.data.email}</span> is confirmed.
          </p>
        ) : verify.isError ? (
          <p className="text-sm text-destructive">{verify.error.message}</p>
        ) : (
          <p className="text-sm text-muted-foreground">Confirming…</p>
        )}
        <p className="text-sm">
          <Link to="/login" className="underline underline-offset-4">
            Continue to POW
          </Link>
        </p>
      </Card>
    </AuthFrame>
  )
}
