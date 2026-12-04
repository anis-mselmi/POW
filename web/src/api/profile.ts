import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type EngineerProfile = components['schemas']['EngineerProfileOut']
export type EngineerProfileIn = components['schemas']['EngineerProfileIn']
export type MeasuredSkill = components['schemas']['SkillOut']

export function useEngineerProfile() {
  return useQuery({ queryKey: ['engineer-profile'], queryFn: async () => unwrap(await api.GET('/api/engineer/profile')) })
}

export function useSaveEngineerProfile() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (body: EngineerProfileIn) => unwrap(await api.PUT('/api/engineer/profile', { body })),
    onSuccess: (saved) => {
      client.setQueryData(['engineer-profile'], saved)
      void client.invalidateQueries({ queryKey: ['matches'] })
    },
  })
}

export function useMySkills() {
  return useQuery({ queryKey: ['my-skills'], queryFn: async () => unwrap(await api.GET('/api/me/skills')) })
}

export function useMyApplications() {
  return useQuery({ queryKey: ['my-applications'], queryFn: async () => unwrap(await api.GET('/api/me/applications')) })
}

export function usePortfolio(engineerId: number) {
  return useQuery({
    queryKey: ['portfolio', engineerId],
    enabled: Number.isInteger(engineerId) && engineerId > 0,
    queryFn: async () => unwrap(await api.GET('/api/engineers/{engineer_id}/portfolio', { params: { path: { engineer_id: engineerId } } })),
  })
}
