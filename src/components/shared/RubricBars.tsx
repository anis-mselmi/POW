import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import { RUBRIC, rubricAverage } from '@/lib/format'
import type { RubricScores } from '@/types'

export function RubricBars({ scores }: { scores: RubricScores }) {
  return (
    <div className="space-y-2.5">
      {RUBRIC.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-muted-foreground">{r.label}</span>
            <span className="font-medium tabular-nums">{scores[r.key]}/5</span>
          </div>
          <div className="flex gap-1" aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className={`h-1.5 flex-1 rounded-full ${n <= scores[r.key] ? 'bg-primary' : 'bg-muted'}`} />
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between border-t pt-2 text-sm">
        <span className="text-muted-foreground">Overall</span>
        <span className="font-semibold tabular-nums">{rubricAverage(scores)}%</span>
      </div>
    </div>
  )
}

export function RubricRadar({ scores, height = 220 }: { scores: RubricScores; height?: number }) {
  const data = RUBRIC.map((r) => ({ subject: r.label.replace('Technical ', ''), value: scores[r.key] }))
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="70%">
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="subject" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
          <Radar dataKey="value" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.25} isAnimationActive={false} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  )
}
