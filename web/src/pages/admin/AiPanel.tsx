import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { SectionTitle, Stat } from '@/components/shared/Blocks'
import { SourceTag } from '@/components/shared/MatchScore'

const GATE_LABEL: Record<string, { title: string; model: string }> = {
  ranking_outcomes: { title: 'Ranking outcomes', model: 'pow-rank' },
  quiz_answers: { title: 'Quiz answers', model: 'pow-skill' },
  graded_submissions: { title: 'Graded submissions', model: 'pow-score' },
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`)

/** AI status (which predictor serves, fallbacks, overrides) and the real-data counters that open Gate B. */
export function AiPanel() {
  const info = useQuery({ queryKey: ['ai', 'info'], queryFn: async () => unwrap(await api.GET('/api/ai/info')).data as Record<string, unknown> })
  const data = useQuery({ queryKey: ['ai', 'data'], queryFn: async () => unwrap(await api.GET('/api/ai/data')) })

  if (info.isPending || data.isPending) return <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading AI status" />
  if (!info.data || !data.data) return <p className="text-sm text-muted-foreground">{(info.error ?? data.error)?.message}</p>
  const i = info.data
  const d = data.data
  const modelServing = i.model_available === true

  return (
    <div className="space-y-6">
      <Card className="gap-4 p-5">
        <SectionTitle title={<span className="flex items-center gap-2">AI status <SourceTag source={modelServing ? 'ai' : 'rules'} /></span>} className="mb-0" />
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Backend" value={String(i.backend)} />
          <Stat label="Serving" value={modelServing ? 'Model' : 'Rules'} />
          <Stat label="Model traffic" value={`${String(i.traffic_percent)}%`} />
          <Stat label="Shadow mode" value={i.shadow ? 'On' : 'Off'} />
          <Stat label={`Fallback rate (${String(i.window_days)} d)`} value={pct(i.fallback_rate as number | null)} />
          <Stat label="Reviewer overrides of drafts" value={pct(i.override_rate as number | null)} />
        </dl>
        {typeof i.model_error === 'string' && i.model_error && <p className="text-sm text-warning">Model not loaded: {i.model_error}. Rules are serving, as designed.</p>}
        <p className="text-xs text-muted-foreground">Switching to a model needs only environment variables (AI_BACKEND, MODEL_REVISIONS) once a model passes its gate. The AI suggests; people decide.</p>
      </Card>

      <Card className="gap-5 p-5">
        <SectionTitle title="Pilot data for Gate B" className="mb-0" action={<span className="text-xs text-muted-foreground">Real users only · synthetic and demo data excluded</span>} />
        <div className="grid gap-4 md:grid-cols-3">
          {Object.entries(d.gate_b).map(([key, g]) => (
            <div key={key} className="space-y-2" aria-label={GATE_LABEL[key]?.title ?? key}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{GATE_LABEL[key]?.title ?? key}</span>
                <span className="font-mono text-xs text-muted-foreground">{GATE_LABEL[key]?.model}</span>
              </div>
              <Progress value={Math.min(100, (g.current / g.target) * 100)} className="h-1.5" />
              <div className={cn('text-xs', g.met ? 'text-teal' : 'text-muted-foreground')}>
                {g.current.toLocaleString()} / {g.target.toLocaleString()} {g.met ? '· gate met' : ''}
              </div>
            </div>
          ))}
        </div>
        <div>
          <div className="eyebrow mb-2">Ranking funnel (real engineers)</div>
          <dl className="grid grid-cols-4 gap-3">
            <Stat label="Shown" value={d.funnel.shown.toLocaleString()} />
            <Stat label="Applied" value={d.funnel.applied.toLocaleString()} />
            <Stat label="Passed quiz" value={d.funnel.passed.toLocaleString()} />
            <Stat label="Accepted" value={d.funnel.accepted.toLocaleString()} />
          </dl>
        </div>
        <p className="text-xs text-muted-foreground">A model is trained and published only when its gate is met with real pilot data and it beats the current one on time-held-out evaluation.</p>
      </Card>
    </div>
  )
}
