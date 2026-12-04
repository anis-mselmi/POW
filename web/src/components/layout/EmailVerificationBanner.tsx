import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useMe } from '@/api/session'
import { useResendVerification } from '@/api/account-email'

export function EmailVerificationBanner() {
  const me = useMe()
  const resend = useResendVerification()
  const user = me.data
  if (!user || user.email_verified) return null
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-accent/50 px-4 py-2 text-sm sm:px-6">
      <span>
        Confirm <span className="font-medium">{user.email}</span> using the link we emailed you.
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={resend.isPending || resend.isSuccess}
        onClick={() =>
          resend.mutate(undefined, {
            onSuccess: () => toast.success('Verification email sent'),
            onError: (e) => toast.error(e.message),
          })
        }
      >
        {resend.isSuccess ? 'Sent' : 'Send again'}
      </Button>
    </div>
  )
}
