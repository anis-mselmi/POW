import { Link, useNavigate } from 'react-router-dom'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { api, unwrap } from '@/api/client'
import { meKey } from '@/api/session'
import { ROLE_LABEL } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthFrame } from './AuthFrame'
import { ROLE_META } from './role-meta'

const ROLES = ['engineer', 'company'] as const

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your full name'),
  email: z.email('Enter a valid email address'),
  password: z.string().min(10, 'Use at least 10 characters'),
  role: z.enum(ROLES),
  accept: z.boolean().refine((v) => v, 'Please accept the terms'),
})
type Values = z.infer<typeof schema>

export default function RegisterPage() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const { register, handleSubmit, control, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', role: 'engineer', accept: false },
  })
  const e = formState.errors

  const onSubmit = async (v: Values) => {
    try {
      const out = unwrap(await api.POST('/api/auth/register', { body: { name: v.name.trim(), email: v.email, password: v.password, role: v.role } }))
      client.setQueryData(meKey, out.user)
      void client.resetQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
      toast.success('Account created')
      navigate(v.role === 'engineer' ? '/engineer/profile' : '/company/verification')
    } catch (err) {
      setError('email', { message: err instanceof Error ? err.message : 'Registration failed' })
    }
  }

  return (
    <AuthFrame title="Create your account" subtitle="Engineers prove skills on real challenges. Companies publish challenges and hire from verified work.">
      <Card className="p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">I am joining as</legend>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  {ROLES.map((r) => {
                    const M = ROLE_META[r]
                    return (
                      <button
                        type="button"
                        key={r}
                        role="radio"
                        aria-checked={field.value === r}
                        onClick={() => field.onChange(r)}
                        className={cn('flex items-center gap-2 rounded-lg border p-2.5 text-left text-sm transition-colors', field.value === r ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent')}
                      >
                        <M.icon className="size-4 text-primary" aria-hidden /> {ROLE_LABEL[r]}
                      </button>
                    )
                  })}
                </div>
              )}
            />
            <p className="text-xs text-muted-foreground">Reviewers and recruiters are invited by their company.</p>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" autoComplete="name" aria-invalid={!!e.name} {...register('name')} />
            {e.name && <p className="text-xs text-destructive">{e.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" aria-invalid={!!e.email} {...register('email')} />
            {e.email && <p className="text-xs text-destructive">{e.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!e.password} {...register('password')} />
            {e.password && <p className="text-xs text-destructive">{e.password.message}</p>}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...register('accept')} />
            <span className="text-muted-foreground">I agree that challenge results and accepted work may be shown to the companies I apply to.</span>
          </label>
          {e.accept && <p className="text-xs text-destructive">{e.accept.message}</p>}
          <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
            Create account <ArrowRight />
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </Card>
    </AuthFrame>
  )
}
