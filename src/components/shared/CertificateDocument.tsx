import { QRCodeSVG } from 'qrcode.react'
import { BadgeCheck } from 'lucide-react'
import type { Certificate, Company, EngineerProfile } from '@/types'
import { formatDate } from '@/lib/format'
import { Logo } from '@/components/brand/BrandIcons'
import { CompanyAvatar } from './Avatars'
import { cn } from '@/lib/utils'
import { verificationUrl } from '@/lib/format'

export function CertificateDocument({ certificate, engineer, company, className }: { certificate: Certificate; engineer?: EngineerProfile; company?: Company; className?: string }) {
  const url = verificationUrl(certificate.id)
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-xl', className)} style={{ aspectRatio: '1.414 / 1' }}>
      <div className="absolute inset-0 opacity-[0.5]" style={{ background: 'radial-gradient(circle at 0% 0%, #dbeafe 0, transparent 40%), radial-gradient(circle at 100% 100%, #ccfbf1 0, transparent 40%)' }} />
      <div className="absolute inset-3 rounded-xl border border-slate-200 sm:inset-4" />
      <div className="relative flex h-full flex-col p-[5%]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <Logo className="size-6 sm:size-8" />
            <div className="leading-tight">
              <div className="text-xs font-semibold sm:text-sm">
                SkillBridge <span className="text-blue-600">AI</span>
              </div>
              <div className="text-[9px] uppercase tracking-[0.18em] text-slate-500 sm:text-[10px]">Verified Contribution Certificate</div>
            </div>
          </div>
          <div className="text-right text-[9px] text-slate-500 sm:text-[11px]">
            <div className="font-mono font-medium text-slate-700">{certificate.id}</div>
            <div>Issued {formatDate(certificate.issuedAt)}</div>
          </div>
        </div>

        <div className="mt-[4%] flex-1">
          <div className="text-[10px] uppercase tracking-[0.2em] text-slate-500 sm:text-xs">This certifies that</div>
          <div className="mt-1 font-serif text-2xl font-semibold tracking-tight sm:text-4xl" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
            {engineer?.fullName ?? 'Unknown engineer'}
          </div>
          <p className="mt-2 max-w-[85%] text-[11px] text-slate-600 sm:text-sm">
            successfully delivered an accepted technical contribution to <span className="font-semibold text-slate-800">{company?.name}</span> for the challenge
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
              <div className="text-slate-500">Reviewer approval · {company?.name}</div>
              <div className="text-slate-500">Overall evaluation {certificate.overallScore}%</div>
            </div>
          </div>
          <div className="flex items-end gap-2 sm:gap-3">
            <div className="hidden text-right text-[9px] text-slate-500 sm:block sm:text-[10px]">
              <div>Verify at</div>
              <div className="max-w-44 break-all font-mono">{url.replace(/^https?:\/\//, '')}</div>
              <div className="mt-1 font-medium text-amber-700">Prototype demo · not cryptographically verified</div>
            </div>
            <QRCodeSVG value={url} size={72} className="size-12 sm:size-[72px]" level="M" marginSize={0} />
          </div>
        </div>
      </div>
    </div>
  )
}
