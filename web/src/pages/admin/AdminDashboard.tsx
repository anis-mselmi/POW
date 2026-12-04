import { useQuery } from '@tanstack/react-query'
import { Award, Building2, Flag, Scale, ShieldAlert, ShieldCheck, Siren } from 'lucide-react'
import { adminApi } from '@/services/admin'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { KpiCard, PageHeader } from '@/components/shared/Blocks'
import { AuditTrail, LiveAdminGate, LiveFraudMonitor, LiveVerificationQueue } from './LiveAdmin'
import { AiPanel } from './AiPanel'

const POLICIES = [
  { icon: Scale, title: 'Effort limits', text: 'Challenges must declare a maximum effort (hard cap 40h). Engineers can report challenges that exceed their stated scope.' },
  { icon: ShieldCheck, title: 'Compensation transparency', text: 'Every challenge shows compensation type and amount up front. Only open-source challenges may be unpaid.' },
  { icon: ShieldAlert, title: 'Hiring opportunity labels', text: 'Hiring challenges must link to a recruitment opportunity. Passing a quiz never counts as a hiring decision.' },
  { icon: Award, title: 'Certificate approval', text: 'Certificates require an accepted contribution plus explicit approval by a reviewer from the issuing company.' },
]

function Kpis() {
  const queue = useQuery({ queryKey: ['admin', 'queue'], queryFn: adminApi.queue })
  const reports = useQuery({ queryKey: ['admin', 'reports'], queryFn: adminApi.reports })
  const flags = useQuery({ queryKey: ['admin', 'flags'], queryFn: adminApi.flags })
  const companies = queue.data?.companies ?? []
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard index={0} label="Open reports" value={(reports.data?.reports ?? []).filter((r) => r.status === 'open' || r.status === 'investigating').length} icon={Flag} tone="rose" />
      <KpiCard index={1} label="Verification requests" value={companies.filter((c) => c.status === 'PENDING_REVIEW').length} icon={Building2} tone="amber" />
      <KpiCard index={2} label="Open fraud flags" value={(flags.data?.flags ?? []).filter((f) => f.status === 'open' || f.status === 'investigating').length} icon={Siren} tone="violet" />
      <KpiCard index={3} label="Verified companies" value={companies.filter((c) => c.status === 'VERIFIED').length} icon={ShieldCheck} tone="blue" hint={`of ${companies.length} total`} />
    </div>
  )
}

export default function AdminDashboard() {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Platform admin" title="Trust & Safety" description="Every action here is authorised by the server and written to the audit trail." />
      <LiveAdminGate>
        <Kpis />
        <Tabs defaultValue="verification" className="mt-8">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="verification">Verification queue</TabsTrigger>
            <TabsTrigger value="moderation">Reports & fraud flags</TabsTrigger>
            <TabsTrigger value="ai">AI status & pilot data</TabsTrigger>
            <TabsTrigger value="audit">Audit trail</TabsTrigger>
            <TabsTrigger value="policies">Policies</TabsTrigger>
          </TabsList>
          <TabsContent value="verification" className="mt-4">
            <LiveVerificationQueue />
          </TabsContent>
          <TabsContent value="moderation" className="mt-4">
            <LiveFraudMonitor />
          </TabsContent>
          <TabsContent value="ai" className="mt-4">
            <AiPanel />
          </TabsContent>
          <TabsContent value="audit" className="mt-4">
            <AuditTrail />
          </TabsContent>
          <TabsContent value="policies" className="mt-4">
            <div className="grid gap-4 md:grid-cols-2">
              {POLICIES.map((p) => (
                <Card key={p.title} className="gap-2 p-5">
                  <div className="flex items-center gap-2 font-semibold">
                    <p.icon className="size-4 text-primary" /> {p.title}
                  </div>
                  <p className="text-sm text-muted-foreground">{p.text}</p>
                </Card>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </LiveAdminGate>
    </div>
  )
}
