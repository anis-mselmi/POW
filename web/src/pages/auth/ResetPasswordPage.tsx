import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfirmPasswordReset } from '@/api/account-email'
import { AuthFrame } from './AuthFrame'

const schema = z
  .object({
    password: z.string().min(10, 'Use at least 10 characters').max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match' })
type Values = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const uid = params.get('uid') ?? ''
  const token = params.get('token') ?? ''
  const navigate = useNavigate()
  const confirm = useConfirmPasswordReset()
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } })

  const onSubmit = (v: Values) =>
    confirm.mutate(
      { uid, token, password: v.password },
      {
        onSuccess: () => {
          toast.success('Password changed. Sign in with your new password.')
          navigate('/login')
        },
      },
    )

  return (
    <AuthFrame title="Choose a new password" subtitle="Other signed-in sessions end when you change it.">
      <Card className="gap-5 p-6">
        {!uid || !token ? (
          <p className="text-sm">This link is incomplete. Ask for a new one.</p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="password">New password</Label>
              <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!formState.errors.password} {...register('password')} />
              {formState.errors.password && <p className="text-xs text-destructive">{formState.errors.password.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Repeat the new password</Label>
              <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!formState.errors.confirm} {...register('confirm')} />
              {formState.errors.confirm && <p className="text-xs text-destructive">{formState.errors.confirm.message}</p>}
            </div>
            {confirm.isError && <p className="text-sm text-destructive">{confirm.error.message}</p>}
            <Button type="submit" className="w-full" disabled={confirm.isPending}>
              Change password
            </Button>
          </form>
        )}
        <p className="text-center text-sm text-muted-foreground">
          <Link to="/forgot-password" className="underline underline-offset-4">
            Ask for a new link
          </Link>
        </p>
      </Card>
    </AuthFrame>
  )
}
