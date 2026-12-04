import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/Blocks'
import { FigmaIcon, GithubIcon } from '@/components/brand/BrandIcons'

const PLANNED = [
  { name: 'GitHub', icon: GithubIcon, purpose: 'Prove that a submitted pull request was opened by your account.' },
  { name: 'Figma', icon: FigmaIcon, purpose: 'Prove that your account saved versions of a submitted design file.' },
]

export default function IntegrationsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Account" title="Connected accounts" description="Connections that let POW verify who authored submitted work." />
      <Card className="gap-3 p-6">
        <p className="text-sm">
          Account connections are not available yet. Until they are, POW checks that public GitHub and Figma links in your submissions are reachable, and marks authorship as{' '}
          <span className="font-medium">unverified</span> for the reviewer.
        </p>
        <ul className="space-y-3">
          {PLANNED.map((p) => (
            <li key={p.name} className="flex items-start gap-3">
              <p.icon className="mt-0.5 size-5" />
              <div>
                <div className="text-sm font-medium">{p.name}</div>
                <div className="text-sm text-muted-foreground">{p.purpose}</div>
              </div>
            </li>
          ))}
        </ul>
        <div>
          <Button asChild variant="outline">
            <Link to="/engineer/profile">Edit your profile</Link>
          </Button>
        </div>
      </Card>
    </div>
  )
}
