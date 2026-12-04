import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { BadgeCheck, FlaskConical, Loader2, Search, ShieldX } from 'lucide-react'
import { useVerify } from '@/api/certificates'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { UserAvatar } from '@/components/shared/Avatars'
import { Stat, TechTags } from '@/components/shared/Blocks'

const REASON: Record<string, string> = {
  not_found: 'No certificate exists with this ID.',
  code_mismatch: 'The verification code is missing or does not match this certificate. Use the full link shared by the certificate holder.',
  revoked: 'This certificate was revoked.',
}

export default function VerifyPage() {
  const { certificateId = '' } = useParams()
  const [params] = useSearchParams()
  const code = params.get('code') ?? ''
  const result = useVerify(certificateId, code)
  const [id, setId] = useState(certificateId)
  const [codeInput, setCodeInput] = useState(code)
  const navigate = useNavigate()
  const data = result.data

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Certificate verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">Check a POW contribution certificate against the server record.</p>
      </div>

      <form
        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          if (id.trim()) navigate(`/verify/${id.trim()}${codeInput.trim() ? `?code=${encodeURIComponent(codeInput.trim())}` : ''}`)
        }}
      >
        <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="e.g. POW-2026-0401" aria-label="Certificate ID" className="font-mono" />
        <Input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder="Verification code" aria-label="Verification code" className="font-mono" />
        <Button type="submit" variant="outline">
          <Search /> Verify
        </Button>
      </form>

      {!certificateId ? null : result.isPending ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" aria-label="Verifying" />
      ) : data?.valid ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="gap-0 overflow-hidden p-0">
            <div className="flex items-center gap-3 border-b bg-green-500/10 px-6 py-4">
              <BadgeCheck className="size-7 text-green-600" />
              <div>
                <div className="font-semibold text-green-800 dark:text-green-300">Valid certificate · verified by the POW server</div>
                <div className="font-mono text-xs text-muted-foreground">{data.public_id}</div>
              </div>
            </div>
            {data.synthetic && (
              <div className="flex items-start gap-2 border-b bg-amber-500/10 px-6 py-3 text-sm text-amber-900 dark:text-amber-200">
                <FlaskConical className="mt-0.5 size-4 shrink-0" /> Demo record from seeded data. It does not describe a real person or contribution.
              </div>
            )}
            <div className="grid gap-6 p-6 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <UserAvatar name={data.engineer_name ?? '?'} />
                <div>
                  <div className="text-xs text-muted-foreground">Recipient</div>
                  <div className="font-medium">{data.engineer_name}</div>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Issuer</div>
                <div className="font-medium">{data.company_name}</div>
              </div>
              <dl className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
                <Stat label="Challenge" value={data.challenge_title} />
                <Stat label="Issue date" value={data.issued_at ? formatDate(data.issued_at) : '—'} />
                <Stat label="Approved by" value={data.reviewer_name} />
              </dl>
              <div className="sm:col-span-2">
                <div className="mb-1 text-xs text-muted-foreground">Contribution details · overall evaluation {data.overall_score}%</div>
                <p className="text-sm">{data.summary}</p>
                <TechTags items={data.technologies ?? []} className="mt-3" />
              </div>
            </div>
          </Card>
        </motion.div>
      ) : (
        <Card className="items-center gap-3 p-8 text-center">
          <ShieldX className="size-10 text-red-500" />
          <div className="font-semibold">Not verified: “{certificateId}”</div>
          <p className="max-w-md text-sm text-muted-foreground">{result.error?.message ?? REASON[data?.reason ?? 'not_found'] ?? 'The certificate could not be verified.'}</p>
        </Card>
      )}
    </div>
  )
}
