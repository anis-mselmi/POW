import { QRCodeSVG } from 'qrcode.react'
import { BadgeCheck } from 'lucide-react'
import { formatDate, initials } from '@/lib/format'
import { Wordmark } from '@/components/brand/BrandIcons'
import { CompanyAvatar } from './Avatars'
import { cn } from '@/lib/utils'

export interface CertificateView {
  publicId: string
  engineerName: string
  companyName: string
  challengeTitle: string
  summary: string
  technologies: string[]
  reviewerName: string
  overallScore: number
  issuedAt: string
  verifyUrl: string
  synthetic: boolean
}

export function CertificateDocument({ certificate, className }: { certificate: CertificateView; className?: string }) {
  const company = { name: certificate.companyName, initials: initials(certificate.companyName), color: '#17181b' }
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-xl', className)} style={{ aspectRatio: '1.414 / 1' }}>
      <div className="absolute inset-y-0 left-0 w-2 bg-[#17181b]" aria-hidden />
      <div className="absolute inset-3 rounded-xl border border-slate-200 sm:inset-4" />
      <div className="relative flex h-full flex-col p-[5%]">
        <div className="flex items-start justify-between gap-4">
          <div className="leading-tight">
            <Wordmark tone="light" className="h-5 sm:h-7" />
            <div className="mt-1.5 text-[9px] uppercase tracking-[0.18em] text-slate-500 sm:text-[10px]">Verified Contribution Certificate</div>
          </div>
          <div className="text-right text-[9px] text-slate-500 sm:text-[11px]">
            <div className="font-mono font-medium text-slate-700">{certificate.publicId}</div>
            <div>Issued {formatDate(certificate.issuedAt)}</div>
          </div>
        </div>

        <div className="mt-[4%] flex-1">
          <div className="text-[10px] uppercase tracking-[0.2em] text-slate-500 sm:text-xs">This certifies that</div>
          <div className="mt-1 font-serif text-2xl font-semibold tracking-tight sm:text-4xl" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
            {certificate.engineerName}
          </div>
          <p className="mt-2 max-w-[85%] text-[11px] text-slate-600 sm:text-sm">
            successfully delivered an accepted technical contribution to <span className="font-semibold text-slate-800">{certificate.companyName}</span> for the challenge
          </p>
          <div className="mt-1 text-sm font-semibold text-blue-700 sm:text-lg">“{certificate.challengeTitle}”</div>
          <p className="mt-2 line-clamp-3 max-w-[85%] text-[10px] text-slate-600 sm:text-[13px]">{certificate.summary}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {certificate.technologies.map((t) => (
              <span key={t} className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9px] text-slate-600 sm:text-[11px]">
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-end justify-between gap-4 border-t border-slate-200 pt-[2.5%]">
          <div className="flex items-center gap-2 sm:gap-3">
            <CompanyAvatar company={company} size="sm" />
            <div className="text-[10px] leading-tight sm:text-xs">
              <div className="flex items-center gap-1 font-semibold">
                {certificate.reviewerName} <BadgeCheck className="size-3.5 text-blue-600" aria-hidden />
              </div>
              <div className="text-slate-500">Reviewer approval · {certificate.companyName}</div>
              <div className="text-slate-500">Overall evaluation {certificate.overallScore}%</div>
            </div>
          </div>
          <div className="flex items-end gap-2 sm:gap-3">
            <div className="hidden text-right text-[9px] text-slate-500 sm:block sm:text-[10px]">
              <div>Verify at</div>
              <div className="max-w-44 break-all font-mono">{certificate.verifyUrl.replace(/^https?:\/\//, '')}</div>
              {certificate.synthetic && <div className="mt-1 font-medium text-amber-700">Demo record · not a real contribution</div>}
            </div>
            <QRCodeSVG value={certificate.verifyUrl} size={72} className="size-12 sm:size-[72px]" level="M" marginSize={0} />
          </div>
        </div>
      </div>
    </div>
  )
}
