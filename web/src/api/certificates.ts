import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

export type CertificateOut = components['schemas']['CertificateOut']
export type VerifyOut = components['schemas']['VerifyOut']

export function verificationLink(path: string | null | undefined, publicId: string): string {
  return `${window.location.origin}${path ?? `/verify/${publicId}`}`
}

export function useMyCertificates() {
  return useQuery({ queryKey: ['certificates', 'mine'], queryFn: async () => unwrap(await api.GET('/api/me/certificates')) })
}

export function useCertificate(publicId: string) {
  return useQuery({
    queryKey: ['certificate', publicId],
    enabled: !!publicId,
    queryFn: async () => unwrap(await api.GET('/api/certificates/{public_id}', { params: { path: { public_id: publicId } } })),
  })
}

export function useVerify(publicId: string, code: string) {
  return useQuery({
    queryKey: ['verify', publicId, code],
    enabled: !!publicId,
    queryFn: async () => unwrap(await api.GET('/api/verify/{public_id}', { params: { path: { public_id: publicId }, query: { code } } })),
  })
}
