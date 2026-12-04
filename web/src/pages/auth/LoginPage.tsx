import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useAppStore } from '@/store/app-store'
import { passwordSignIn } from '@/api/session'
import { useSwitchUser } from '@/hooks/use-switch-user'
import { featuredDemoUserIds } from '@/data/people'
import { ROLE_HOME, ROLE_LABEL } from '@/lib/format'
import type { Role, User } from '@/types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { UserAvatar } from '@/components/shared/Avatars'
import { PrototypeNotice } from '@/components/shared/Blocks'
import { AuthFrame } from './AuthFrame'

const schema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
})
type Values = z.infer<typeof schema>

export default function LoginPage() {
  const users = useAppStore((s) => s.users)
  const switchUser = useSwitchUser()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')
  const { register, handleSubmit, setError, formState } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  const go = (u: User) => void switchUser(u, { to: next && next.startsWith('/') ? next : ROLE_HOME[u.role] })

  const onSubmit = async (v: Values) => {
    try {
      const user = await passwordSignIn(client, v.email, v.password)
      toast.success(`Signed in as ${user.name}`)
      const role = (user.roles[0] ?? 'engineer') as Role
      navigate(next && next.startsWith('/') ? next : ROLE_HOME[role])
    } catch (e) {
      setError('email', { message: e instanceof Error ? e.message : 'Sign-in failed' })
    }
  }

  const featured = featuredDemoUserIds.map((id) => users.find((u) => u.id === id)).filter((u): u is User => !!u)

  return (
    <AuthFrame title="Sign in" subtitle="Sign in with your account, or pick a demo account below (dev only).">
      <Card className="gap-5 p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" placeholder="yasmine@demo.pow.example" aria-invalid={!!formState.errors.email} {...register('email')} />
            {formState.errors.email && <p className="text-xs text-destructive">{formState.errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="current-password" placeholder="Your password" aria-invalid={!!formState.errors.password} {...register('password')} />
            {formState.errors.password && <p className="text-xs text-destructive">{formState.errors.password.message}</p>}
          </div>
          <Button type="submit" className="w-full">
            Sign in <ArrowRight />
          </Button>
        </form>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Separator className="flex-1" /> Quick demo accounts <Separator className="flex-1" />
        </div>
        <div className="grid gap-2">
          {featured.map((u) => (
            <button key={u.id} onClick={() => go(u)} className="flex items-center gap-3 rounded-lg border p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent">
              <UserAvatar name={u.name} color={u.avatarColor} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{u.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
              </span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{ROLE_LABEL[u.role]}</span>
            </button>
          ))}
        </div>
        <PrototypeNotice>Simulated authentication. Passwords are not checked or stored. Do not enter real credentials.</PrototypeNotice>
      </Card>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        New here? <Link to="/register" className="font-medium text-primary hover:underline">Create a demo account</Link> · <Link to="/select-role" className="font-medium text-primary hover:underline">All demo accounts</Link>
      </p>
    </AuthFrame>
  )
}
