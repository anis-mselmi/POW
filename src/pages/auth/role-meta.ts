import { Building2, ClipboardCheck, Code2, Shield, UserSearch, type LucideIcon } from 'lucide-react'
import type { Role } from '@/types'

export const ROLE_META: Record<Role, { icon: LucideIcon; description: string }> = {
  engineer: { icon: Code2, description: 'Discover challenges, pass quizzes, submit contributions and earn certificates.' },
  company: { icon: Building2, description: 'Publish challenges, track applications and monitor your hiring funnel.' },
  reviewer: { icon: ClipboardCheck, description: 'Evaluate submissions on a rubric, accept work and approve certificates.' },
  recruiter: { icon: UserSearch, description: 'Shortlist proven engineers and run the interview pipeline.' },
  admin: { icon: Shield, description: 'Moderate reports, disputes and company verification requests.' },
}
