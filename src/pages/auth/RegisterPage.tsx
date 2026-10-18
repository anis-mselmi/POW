import { Link, useNavigate } from 'react-router-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { Role } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PrototypeNotice } from '@/components/shared/Blocks'
import { AuthFrame } from './AuthFrame'
import { ROLE_META } from './role-meta'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'Use at least 8 characters (demo only, never stored)'),
    role: z.enum(['engineer', 'company', 'reviewer', 'recruiter']),
    companyName: z.string().trim().optional(),
    accept: z.boolean().refine((v) => v, 'Please acknowledge that this is a prototype'),
  })
  .refine((v) => v.role === 'engineer' || (v.companyName && v.companyName.length >= 2), { message: 'Company name is required for company roles', path: ['companyName'] })

type Values = z.infer<typeof schema>

export default function RegisterPage() {
  const registerUser = useAppStore((s) => s.register)
  const navigate = useNavigate()
  const { register, handleSubmit, control, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', role: 'engineer', companyName: '', accept: false },
  })
  const role = useWatch({ control, name: 'role' })
  const e = formState.errors

  const onSubmit = (v: Values) => {
    const res = registerUser({ name: v.name, email: v.email, role: v.role, companyName: v.companyName })
    if (!res.ok) {
      setError('email', { message: res.error })
      return
    }
    toast.success('Demo account created', { description: 'Stored only in this browser.' })
    navigate(v.role === 'engineer' ? '/engineer/profile' : ROLE_HOME[v.role as Role])
  }

  return (
    <AuthFrame title="Create a demo account" subtitle="Accounts live in localStorage only — perfect for presentations.">
      <Card className="p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">I am joining as</legend>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  {(['engineer', 'company', 'reviewer', 'recruiter'] as const).map((r) => {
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
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" aria-invalid={!!e.name} {...register('name')} />
            {e.name && <p className="text-xs text-destructive">{e.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" aria-invalid={!!e.email} {...register('email')} />
            {e.email && <p className="text-xs text-destructive">{e.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!e.password} {...register('password')} />
            {e.password && <p className="text-xs text-destructive">{e.password.message}</p>}
          </div>
          {role !== 'engineer' && (
            <div className="space-y-1.5">
              <Label htmlFor="companyName">Company name</Label>
              <Input id="companyName" placeholder="e.g. NovaGrid Systems or a new fictional company" aria-invalid={!!e.companyName} {...register('companyName')} />
              <p className="text-xs text-muted-foreground">New companies start as “verification pending” and appear in the admin queue.</p>
              {e.companyName && <p className="text-xs text-destructive">{e.companyName.message}</p>}
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...register('accept')} />
            <span className="text-muted-foreground">I understand this is a prototype with simulated identity and no real security.</span>
          </label>
          {e.accept && <p className="text-xs text-destructive">{e.accept.message}</p>}
          <Button type="submit" className="w-full">
            Create account
          </Button>
          <PrototypeNotice>Do not use real passwords. Nothing leaves your browser.</PrototypeNotice>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Already have one? <Link to="/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </AuthFrame>
  )
}
