import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Gauge, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useEngineerProfile, useMySkills, useSaveEngineerProfile, type EngineerProfile } from '@/api/profile'
import { useMe } from '@/api/session'
import { AVAILABILITY_LABEL, DIFFICULTY_LABEL, formatDate } from '@/lib/format'
import type { Availability, Difficulty, EngineeringField } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState, PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { UserAvatar } from '@/components/shared/Avatars'
import { SourceTag } from '@/components/shared/MatchScore'

const FIELDS: EngineeringField[] = ['Backend', 'Frontend', 'Full-stack', 'Data & ML', 'DevOps & Cloud', 'Product Design', 'QA & Testing', 'Mobile']
const AVAILABILITY: Availability[] = ['open-to-work', 'freelance', 'internship', 'not-available']
const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'expert']

const schema = z.object({
  headline: z.string().trim().max(160),
  specialization: z.string(),
  availability: z.enum(AVAILABILITY as [Availability, ...Availability[]]),
  hours: z.string().refine((v) => v.trim() === '' || (/^\d+$/.test(v.trim()) && Number(v) <= 168), 'Enter whole hours between 0 and 168'),
  preferredDifficulty: z.enum(DIFFICULTIES as [Difficulty, ...Difficulty[]]),
  interests: z.array(z.string()).max(10),
})
type Values = z.infer<typeof schema>

const toValues = (p: EngineerProfile): Values => ({
  headline: p.headline ?? '',
  specialization: p.specialization ?? '',
  availability: p.availability as Availability,
  hours: p.availability_hours_per_week === null || p.availability_hours_per_week === undefined ? '' : String(p.availability_hours_per_week),
  preferredDifficulty: p.preferred_difficulty as Difficulty,
  interests: p.interests ?? [],
})

function ProfileForm({ profile }: { profile: EngineerProfile }) {
  const save = useSaveEngineerProfile()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(profile) })
  const e = form.formState.errors

  const onSubmit = (v: Values) =>
    save.mutate(
      {
        headline: v.headline.trim(),
        specialization: v.specialization,
        availability: v.availability,
        availability_hours_per_week: v.hours.trim() === '' ? null : Number(v.hours),
        preferred_difficulty: v.preferredDifficulty,
        interests: v.interests,
      },
      { onSuccess: () => toast.success('Profile saved', { description: 'Match scores use your new preferences.' }), onError: (err) => toast.error(err.message) },
    )

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Card className="gap-5 p-6">
        <SectionTitle title="Matching preferences" className="mb-0" />
        <div className="space-y-1.5">
          <Label htmlFor="headline">Headline</Label>
          <Input id="headline" {...form.register('headline')} placeholder="Full-stack engineer focused on React and clean APIs" />
          {e.headline && <p className="text-xs text-destructive">{e.headline.message}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="specialization">Specialization</Label>
            <Controller
              control={form.control}
              name="specialization"
              render={({ field }) => (
                <Select value={field.value || undefined} onValueChange={field.onChange}>
                  <SelectTrigger id="specialization" className="w-full">
                    <SelectValue placeholder="Select…" />
                  </SelectTrigger>
                  <SelectContent>
                    {FIELDS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="preferredDifficulty">Preferred difficulty</Label>
            <Controller
              control={form.control}
              name="preferredDifficulty"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="preferredDifficulty" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DIFFICULTIES.map((d) => (
                      <SelectItem key={d} value={d}>
                        {DIFFICULTY_LABEL[d]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="availability">Availability</Label>
            <Controller
              control={form.control}
              name="availability"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="availability" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITY.map((a) => (
                      <SelectItem key={a} value={a}>
                        {AVAILABILITY_LABEL[a]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hours">Hours per week for challenges</Label>
            <Input id="hours" inputMode="numeric" {...form.register('hours')} placeholder="e.g. 10" aria-invalid={!!e.hours} />
            {e.hours ? <p className="text-xs text-destructive">{e.hours.message}</p> : <p className="text-xs text-muted-foreground">Needed for match scores: a challenge fits when its effort cap fits your week.</p>}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Interests</Label>
          <Controller
            control={form.control}
            name="interests"
            render={({ field }) => (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Interests">
                {FIELDS.map((f) => {
                  const on = field.value.includes(f)
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={on}
                      onClick={() => field.onChange(on ? field.value.filter((x) => x !== f) : [...field.value, f])}
                      className={cn('rounded-full border px-3 py-1 text-xs font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
                    >
                      {f}
                    </button>
                  )
                })}
              </div>
            )}
          />
        </div>
        <p className="text-xs text-muted-foreground">Name, location, university and biography are never used for matching.</p>
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save profile
          </Button>
        </div>
      </Card>
    </form>
  )
}

function MeasuredSkills() {
  const skills = useMySkills()
  const measured = skills.data?.measured ?? []
  return (
    <Card className="gap-4 p-6">
      <SectionTitle title={<span className="flex items-center gap-2"><Gauge className="size-4" /> Skill levels · measured by quiz</span>} className="mb-0" />
      {skills.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading skills" />
      ) : measured.length === 0 ? (
        <EmptyState title="No measured skills yet" description="Take a qualification quiz: your answers measure your level per skill." className="py-4" />
      ) : (
        <ul className="space-y-3" aria-label="Measured skills">
          {measured.map((s) => (
            <li key={s.skill} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">{s.skill}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {Math.round(s.level * 100)}% <SourceTag source={s.source === 'rules' ? 'rules' : 'ai'} demo={s.synthetic_demo} />
                </span>
              </div>
              <Progress value={Math.round(s.level * 100)} className="h-1.5" />
              <div className="text-[11px] text-muted-foreground">Updated {formatDate(s.updated_at)}</div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">Only levels measured from your quiz answers count for matching. They are estimates, not certifications.</p>
    </Card>
  )
}

export default function ProfilePage() {
  const me = useMe().data
  const profile = useEngineerProfile()

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Engineer profile" title={me?.name ?? 'Profile'} description="What POW uses to rank challenges for you, and the skill levels your quizzes have measured." />
      {me && (
        <div className="flex items-center gap-3">
          <UserAvatar name={me.name} size="lg" />
          <div className="text-sm text-muted-foreground">{me.email}</div>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {profile.isPending ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading profile" />
        ) : profile.data ? (
          <ProfileForm profile={profile.data} />
        ) : (
          <EmptyState title="Profile unavailable" description={profile.error?.message} />
        )}
        <MeasuredSkills />
      </div>
    </div>
  )
}
