import { describe, expect, it } from 'vitest'
import { mockApi } from '@/test/api'
import { companyVerificationApi } from './verification'

describe('companyVerificationApi', () => {
  it('uploads documents as multipart form data', async () => {
    const api = mockApi({ 'POST /api/company/evidence': { body: { company: null, requests: [], evidence: [] } } })
    await companyVerificationApi.upload(new File(['%PDF-1.4'], 'extract.pdf', { type: 'application/pdf' }), 'business-registration')
    const request = api.calls.find((c) => new URL(c.url).pathname === '/api/company/evidence')!
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/)
    expect(request.headers.get('X-CSRFToken')).toBe('test-token')
  })

  it('sends company details in the API field names', async () => {
    let body: Record<string, unknown> = {}
    mockApi({
      'PUT /api/company/profile': async (request) => {
        body = await request.json()
        return { body: { id: 1 } }
      },
    })
    await companyVerificationApi.save({ legalName: 'Acme', country: 'TN', website: 'https://acme.tn', emailDomain: 'acme.tn', address: 'Rue 1, Tunis', representativeName: 'A B', representativeRole: 'CEO' })
    expect(body).toMatchObject({ legal_name: 'Acme', email_domain: 'acme.tn', registration_number: null })
  })
})
