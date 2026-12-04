import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Award, Bell, Briefcase, CalendarDays, CheckCheck, FileQuestion, Info, MessageSquareText, Send, Shield, ThumbsUp, Unlock, Upload, type LucideIcon } from 'lucide-react'
import { useMarkRead, useNotifications } from '@/api/notifications'
import { formatDateTime, timeAgo } from '@/lib/format'
import type { NotificationKind } from '@/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, PageHeader } from '@/components/shared/Blocks'

const ICONS: Record<NotificationKind, LucideIcon> = {
  application: Send,
  quiz: FileQuestion,
  unlock: Unlock,
  submission: Upload,
  feedback: MessageSquareText,
  accepted: ThumbsUp,
  certificate: Award,
  interview: CalendarDays,
  recruitment: Briefcase,
  moderation: Shield,
  system: Info,
}

export default function NotificationsPage() {
  const notifications = useNotifications()
  const mark = useMarkRead()
  const markRead = (id: number) => mark.mutate({ ids: [id] })
  const markAll = () => mark.mutate({ all: true })
  const navigate = useNavigate()
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const unread = notifications.filter((n) => !n.read)
  const shown = tab === 'all' ? notifications : unread

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Updates from applications, quizzes, reviews, certificates and recruitment."
        actions={<Button variant="outline" onClick={markAll} disabled={unread.length === 0}><CheckCheck /> Mark all as read</Button>}
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'all' | 'unread')} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">All ({notifications.length})</TabsTrigger>
          <TabsTrigger value="unread">Unread ({unread.length})</TabsTrigger>
        </TabsList>
      </Tabs>
      {shown.length === 0 ? (
        <EmptyState icon={Bell} title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'} description="Updates about your applications, reviews and recruitment show up here." />
      ) : (
        <Card className="gap-0 divide-y p-0">
          {shown.map((n) => {
            const Icon = ICONS[n.kind]
            return (
              <button
                key={n.id}
                onClick={() => {
                  markRead(n.id)
                  if (n.link) navigate(n.link)
                }}
                className={cn('flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-accent/50', !n.read && 'bg-primary/[0.04]')}
              >
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', n.read ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary')}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-medium">{n.title}</span>
                    {!n.read && <span className="size-1.5 rounded-full bg-primary" aria-label="Unread" />}
                  </span>
                  <span className="block text-sm text-muted-foreground">{n.body}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground" title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</span>
              </button>
            )
          })}
        </Card>
      )}
    </div>
  )
}
