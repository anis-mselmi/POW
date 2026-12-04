import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRequestPasswordReset } from '@/api/account-email'
import { AuthFrame } from './AuthFrame'

const schema = z.object({ email: z.email('Enter a valid email address') })
type Values = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const request = useRequestPasswordReset()
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  return (
    <AuthFrame title="Reset your password" subtitle="We email you a link that is valid for one hour.">
      <Card className="gap-5 p-6">
        {request.isSuccess ? (
          <p className="text-sm" role="status">
            If an account exists for that address, a reset link is on its way. Check your inbox and spam folder.
          </p>
        ) : (
          <form onSubmit={handleSubmit((v) => request.mutate(v.email))} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!formState.errors.email} {...register('email')} />
              {formState.errors.email && <p className="text-xs text-destructive">{formState.errors.email.message}</p>}
              {request.isError && <p className="text-xs text-destructive">{request.error.message}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={request.isPending}>
              Send reset link
            </Button>
          </form>
        )}
        <p className="text-center text-sm text-muted-foreground">
          <Link to="/login" className="underline underline-offset-4">
            Back to sign in
          </Link>
        </p>
      </Card>
    </AuthFrame>
  )
}
