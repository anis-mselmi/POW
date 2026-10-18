import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Award, ExternalLink, GitPullRequest, MapPin, Plus, Save, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/app-store'
import { useChallengeMap, useCompanyMap, useCurrentEngineer } from '@/hooks/use-session'
import { isProviderUrl, isValidUrl } from '@/lib/validation'
import { AVAILABILITY_LABEL, DIFFICULTY_LABEL, formatDate } from '@/lib/format'
import type { Availability, Difficulty, EducationLevel, EngineerProfile, EngineeringField, Proficiency } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader, SectionTitle } from '@/components/shared/Blocks'
import { UserAvatar } from '@/components/shared/Avatars'

const FIELDS: EngineeringField[] = ['Backend', 'Frontend', 'Full-stack', 'Data & ML', 'DevOps & Cloud', 'Product Design', 'QA & Testing', 'Mobile']
const EDU: EducationLevel[] = ['Bachelor', 'Master', 'Engineering Degree', 'PhD', 'Bootcamp', 'Self-taught']
const LEVELS: Proficiency[] = ['beginner', 'intermediate', 'advanced', 'expert']
const AVAIL: Availability[] = ['open-to-work', 'freelance', 'internship', 'not-available']
const DIFFS: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'expert']

const link = (check: (v: string) => boolean, msg: string) => z.string().trim().refine((v) => v === '' || check(v), msg)

const schema = z.object({
  fullName: z.string().trim().min(2, 'Name is required'),
  headline: z.string().trim().min(10, 'Write a short headline (10+ characters)').max(120),
  specialization: z.enum(FIELDS as [EngineeringField, ...EngineeringField[]]),
  university: z.string().trim().max(120),
  educationLevel: z.enum(EDU as [EducationLevel, ...EducationLevel[]]),
  bio: z.string().trim().max(800),
  location: z.string().trim().max(80),
  availability: z.enum(AVAIL as [Availability, ...Availability[]]),
  preferredDifficulty: z.enum(DIFFS as [Difficulty, ...Difficulty[]]),
  interests: z.array(z.string()).min(1, 'Pick at least one interest'),
  skills: z.array(z.object({ name: z.string().min(1), level: z.enum(LEVELS as [Proficiency, ...Proficiency[]]) })),
  github: link((v) => isProviderUrl('github', v), 'Use https://github.com/username'),
  gitlab: link((v) => isProviderUrl('gitlab', v), 'Use https://gitlab.com/username'),
  figma: link((v) => isValidUrl(v) && v.includes('figma.com'), 'Use a figma.com URL'),
  linkedin: link((v) => isProviderUrl('linkedin', v), 'Use https://www.linkedin.com/in/name'),
  portfolio: link(isValidUrl, 'Enter a valid URL'),
})
type Values = z.infer<typeof schema>

const toValues = (p: EngineerProfile): Values => ({
  fullName: p.fullName,
  headline: p.headline,
  specialization: p.specialization,
  university: p.university,
  educationLevel: p.educationLevel,
  bio: p.bio,
  location: p.location,
  availability: p.availability,
  preferredDifficulty: p.preferredDifficulty,
  interests: p.interests,
  skills: p.skills,
  github: p.links.github ?? '',
  gitlab: p.links.gitlab ?? '',
  figma: p.links.figma ?? '',
  linkedin: p.links.linkedin ?? '',
  portfolio: p.links.portfolio ?? '',
})

function Field({ label, error, children, htmlFor }: { label: string; error?: string; children: React.ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function EnumSelect<T extends string>({ id, value, onChange, options, label }: { id: string; value: T; onChange: (v: T) => void; options: T[]; label?: (v: T) => string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map((o) => <SelectItem key={o} value={o}>{label ? label(o) : o}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export default function ProfilePage() {
  const engineer = useCurrentEngineer()
  const update = useAppStore((s) => s.updateEngineerProfile)
  const allSubs = useAppStore((s) => s.submissions)
  const allCerts = useAppStore((s) => s.certificates)
  const chMap = useChallengeMap()
  const companies = useCompanyMap()
  const [skillName, setSkillName] = useState('')
  const [skillLevel, setSkillLevel] = useState<Proficiency>('intermediate')

  const form = useForm<Values>({ resolver: zodResolver(schema), values: engineer ? toValues(engineer) : undefined, resetOptions: { keepDirtyValues: true } })
  const skills = useFieldArray({ control: form.control, name: 'skills' })
  const e = form.formState.errors
  const watched = useWatch({ control: form.control }) as Values

  const timeline = useMemo(() => {
    if (!engineer) return []
    return allSubs
      .filter((s) => s.engineerId === engineer.id && s.status !== 'draft')
      .map((s) => ({ sub: s, cert: allCerts.find((c) => c.submissionId === s.id) }))
      .sort((a, b) => b.sub.updatedAt.localeCompare(a.sub.updatedAt))
  }, [allSubs, allCerts, engineer])

  if (!engineer) return null

  const onSubmit = (v: Values) => {
    const res = update(engineer.id, {
      fullName: v.fullName,
      headline: v.headline,
      specialization: v.specialization,
      university: v.university,
      educationLevel: v.educationLevel,
      bio: v.bio,
      location: v.location,
      availability: v.availability,
      preferredDifficulty: v.preferredDifficulty,
      interests: v.interests as EngineeringField[],
      skills: v.skills,
      links: {
        github: v.github || undefined,
        gitlab: v.gitlab || undefined,
        figma: v.figma || undefined,
        linkedin: v.linkedin || undefined,
        portfolio: v.portfolio || undefined,
      },
    })
    if (res.ok) {
      toast.success('Profile saved', { description: 'Stored in this browser’s localStorage.' })
      form.reset(v)
    } else toast.error(res.error)
  }

  const addSkill = () => {
    const name = skillName.trim()
    if (!name) return
    if (watched.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      toast.error('Skill already added')
      return
    }
    skills.append({ name, level: skillLevel })
    setSkillName('')
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <PageHeader
        eyebrow="Engineer profile"
        title="Edit your professional profile"
        description="This information powers your public portfolio and the prototype match score."
        actions={
          <>
            <Button asChild variant="outline"><Link to={`/portfolio/${engineer.id}`}><ExternalLink /> Public portfolio</Link></Button>
            <Button type="submit" disabled={!form.formState.isDirty}><Save /> Save changes</Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card className="gap-5 p-6">
            <SectionTitle title="Basics" className="mb-0" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="fullName" error={e.fullName?.message}><Input id="fullName" {...form.register('fullName')} /></Field>
              <Field label="Location" htmlFor="location" error={e.location?.message}><Input id="location" {...form.register('location')} /></Field>
            </div>
            <Field label="Professional headline" htmlFor="headline" error={e.headline?.message}><Input id="headline" {...form.register('headline')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Engineering specialization" htmlFor="specialization">
                <Controller control={form.control} name="specialization" render={({ field }) => <EnumSelect id="specialization" value={field.value} onChange={field.onChange} options={FIELDS} />} />
              </Field>
              <Field label="Employment availability" htmlFor="availability">
                <Controller control={form.control} name="availability" render={({ field }) => <EnumSelect id="availability" value={field.value} onChange={field.onChange} options={AVAIL} label={(v) => AVAILABILITY_LABEL[v]} />} />
              </Field>
              <Field label="University" htmlFor="university" error={e.university?.message}><Input id="university" {...form.register('university')} /></Field>
              <Field label="Education level" htmlFor="educationLevel">
                <Controller control={form.control} name="educationLevel" render={({ field }) => <EnumSelect id="educationLevel" value={field.value} onChange={field.onChange} options={EDU} />} />
              </Field>
            </div>
            <Field label="Biography" htmlFor="bio" error={e.bio?.message}><Textarea id="bio" rows={4} {...form.register('bio')} /></Field>
          </Card>

          <Card className="gap-5 p-6">
            <SectionTitle title="Technical skills" className="mb-0" />
            <div className="flex flex-wrap gap-2">
              {skills.fields.map((f, i) => (
                <span key={f.id} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-1 pl-3 pr-1 text-sm">
                  {f.name}
                  <select
                    aria-label={`${f.name} level`}
                    className="rounded bg-muted px-1 py-0.5 text-[11px] text-muted-foreground"
                    value={watched.skills[i]?.level ?? f.level}
                    onChange={(ev) => form.setValue(`skills.${i}.level`, ev.target.value as Proficiency, { shouldDirty: true })}
                  >
                    {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                  <button type="button" onClick={() => skills.remove(i)} className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Remove ${f.name}`}>
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
              {skills.fields.length === 0 && <p className="text-sm text-muted-foreground">No skills yet — add a few so matching works.</p>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={skillName} onChange={(ev) => setSkillName(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addSkill() } }} placeholder="e.g. Kubernetes" aria-label="New skill" />
              <EnumSelect id="skill-level" value={skillLevel} onChange={setSkillLevel} options={LEVELS} label={(l) => l[0].toUpperCase() + l.slice(1)} />
              <Button type="button" variant="outline" onClick={addSkill}><Plus /> Add</Button>
            </div>
          </Card>

          <Card className="gap-5 p-6">
            <SectionTitle title="Career interests" className="mb-0" />
            <Controller
              control={form.control}
              name="interests"
              render={({ field }) => (
                <div className="flex flex-wrap gap-2">
                  {FIELDS.map((f) => {
                    const on = field.value.includes(f)
                    return (
                      <button type="button" key={f} aria-pressed={on} onClick={() => field.onChange(on ? field.value.filter((x) => x !== f) : [...field.value, f])}
                        className={cn('rounded-full border px-3 py-1 text-xs font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')}>
                        {f}
                      </button>
                    )
                  })}
                </div>
              )}
            />
            {e.interests && <p className="text-xs text-destructive">{e.interests.message}</p>}
            <Field label="Preferred challenge difficulty" htmlFor="preferredDifficulty">
              <Controller control={form.control} name="preferredDifficulty" render={({ field }) => <EnumSelect id="preferredDifficulty" value={field.value} onChange={field.onChange} options={DIFFS} label={(d) => DIFFICULTY_LABEL[d]} />} />
            </Field>
          </Card>

          <Card className="gap-5 p-6">
            <SectionTitle title="Links" className="mb-0" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="GitHub URL" htmlFor="github" error={e.github?.message}><Input id="github" placeholder="https://github.com/username" {...form.register('github')} /></Field>
              <Field label="GitLab URL" htmlFor="gitlab" error={e.gitlab?.message}><Input id="gitlab" placeholder="https://gitlab.com/username" {...form.register('gitlab')} /></Field>
              <Field label="Figma URL" htmlFor="figma" error={e.figma?.message}><Input id="figma" placeholder="https://www.figma.com/@handle" {...form.register('figma')} /></Field>
              <Field label="LinkedIn URL" htmlFor="linkedin" error={e.linkedin?.message}><Input id="linkedin" placeholder="https://www.linkedin.com/in/name" {...form.register('linkedin')} /></Field>
              <Field label="Portfolio URL" htmlFor="portfolio" error={e.portfolio?.message}><Input id="portfolio" placeholder="https://you.dev" {...form.register('portfolio')} /></Field>
            </div>
            <p className="text-xs text-muted-foreground">Links are format-checked only; ownership is not verified in this prototype. Manage link status on the <Link to="/integrations" className="text-primary hover:underline">Integrations</Link> page.</p>
          </Card>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <Card className="gap-4 overflow-hidden p-0">
            <div className="h-16 bg-gradient-to-r from-primary/80 to-teal/80" />
            <div className="-mt-10 px-5 pb-5">
              <UserAvatar name={watched.fullName || engineer.fullName} color={engineer.avatarColor} size="lg" className="ring-4 ring-card" />
              <div className="mt-2 font-semibold">{watched.fullName}</div>
              <div className="text-sm text-muted-foreground">{watched.headline}</div>
              {watched.location && <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" /> {watched.location}</div>}
              <div className="mt-3 flex flex-wrap gap-1">
                {watched.skills.slice(0, 8).map((s) => <span key={s.name} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px]">{s.name}</span>)}
              </div>
              <div className="mt-3 rounded-md bg-teal-500/10 px-2 py-1 text-xs text-teal-700 dark:text-teal-300">{AVAILABILITY_LABEL[watched.availability]}</div>
              <p className="mt-3 text-[11px] text-muted-foreground">Live portfolio preview</p>
            </div>
          </Card>
          <Card className="gap-4 p-5">
            <h2 className="text-sm font-semibold">Contributions timeline</h2>
            {timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">Submitted contributions will appear here.</p>
            ) : (
              <ol className="relative space-y-4 border-l pl-4">
                {timeline.map(({ sub, cert }) => {
                  const c = chMap.get(sub.challengeId)
                  return (
                    <li key={sub.id} className="relative">
                      <span className={cn('absolute -left-[21px] top-1 size-2.5 rounded-full ring-4 ring-card', sub.status === 'accepted' ? 'bg-green-500' : 'bg-muted-foreground/40')} />
                      <div className="text-sm font-medium">{c?.title}</div>
                      <div className="text-xs text-muted-foreground">{companies.get(c?.companyId ?? '')?.name} · {formatDate(sub.updatedAt)} · {sub.status.replace('-', ' ')}</div>
                      <div className="mt-1 flex gap-3 text-xs">
                        {sub.prUrl && <a href={sub.prUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline"><GitPullRequest className="size-3" /> PR</a>}
                        {cert && <Link to={`/certificates/${cert.id}`} className="flex items-center gap-1 text-primary hover:underline"><Award className="size-3" /> {cert.id}</Link>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </Card>
        </aside>
      </div>
    </form>
  )
}
