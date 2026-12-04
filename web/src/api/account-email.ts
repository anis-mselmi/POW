import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { meKey } from './session'

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: async (email: string) => unwrap(await api.POST('/api/auth/password-reset', { body: { email } })),
  })
}

export function useConfirmPasswordReset() {
  return useMutation({
    mutationFn: async (input: { uid: string; token: string; password: string }) =>
      unwrap(await api.POST('/api/auth/password-reset/confirm', { body: input })),
  })
}

export function useVerifyEmail() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (token: string) => unwrap(await api.POST('/api/auth/verify-email', { body: { token } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: meKey }),
  })
}

export function useResendVerification() {
  return useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/auth/verify-email/resend')),
  })
}
