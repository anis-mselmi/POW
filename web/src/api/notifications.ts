import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { useMe } from './session'
import type { NotificationKind } from '@/types'

export interface NotificationView {
  id: number
  kind: NotificationKind
  title: string
  body: string
  link: string
  read: boolean
  createdAt: string
}

const KINDS = new Set<NotificationKind>(['application', 'quiz', 'unlock', 'submission', 'feedback', 'accepted', 'certificate', 'interview', 'recruitment', 'moderation', 'system'])

export function useNotifications() {
  const signedIn = !!useMe().data
  const query = useQuery({
    queryKey: ['notifications'],
    enabled: signedIn,
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await api.GET('/api/notifications')),
  })
  const items: NotificationView[] = (query.data ?? []).map((n) => ({
    id: n.id,
    kind: KINDS.has(n.kind as NotificationKind) ? (n.kind as NotificationKind) : 'system',
    title: n.title,
    body: n.body,
    link: n.link,
    read: n.read,
    createdAt: n.created_at,
  }))
  return items
}

export function useMarkRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { ids?: number[]; all?: boolean }) => unwrap(await api.POST('/api/notifications/read', { body: { ids: input.ids ?? [], all: input.all ?? false } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['notifications'] }),
  })
}
