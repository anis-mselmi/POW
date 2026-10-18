import {
  Award,
  BadgeCheck,
  KeyRound,
  Bell,
  Briefcase,
  ClipboardCheck,
  FilePlus2,
  FolderKanban,
  Gauge,
  KanbanSquare,
  LayoutDashboard,
  Link2,
  Search,
  Settings,
  Shield,
  UserCircle2,
  UserSquare2,
  type LucideIcon,
} from 'lucide-react'
import type { Role, User } from '@/types'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export function navFor(user: User): { section: string; items: NavItem[] }[] {
  const common: NavItem[] = [
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/account', label: 'Live account', icon: KeyRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ]
  const byRole: Record<Role, { section: string; items: NavItem[] }[]> = {
    engineer: [
      {
        section: 'Workspace',
        items: [
          { to: '/engineer', label: 'Dashboard', icon: LayoutDashboard, end: true },
          { to: '/challenges', label: 'Challenges', icon: Search },
          { to: '/recruitment', label: 'Recruitment', icon: Briefcase },
          { to: '/certificates', label: 'Certificates', icon: Award },
        ],
      },
      {
        section: 'Profile',
        items: [
          { to: '/engineer/profile', label: 'Edit profile', icon: UserCircle2 },
          { to: `/portfolio/${user.engineerId}`, label: 'Public portfolio', icon: UserSquare2 },
          { to: '/integrations', label: 'Integrations', icon: Link2 },
        ],
      },
    ],
    company: [
      {
        section: 'Company',
        items: [
          { to: '/company', label: 'Dashboard', icon: LayoutDashboard, end: true },
          { to: '/company/challenges', label: 'Manage challenges', icon: FolderKanban, end: true },
          { to: '/company/challenges/new', label: 'Create challenge', icon: FilePlus2 },
          { to: '/company/verification', label: 'Company verification', icon: BadgeCheck },
          { to: '/recruiter/pipeline', label: 'Recruitment pipeline', icon: KanbanSquare },
          { to: '/challenges', label: 'Marketplace', icon: Search },
        ],
      },
    ],
    reviewer: [
      {
        section: 'Reviews',
        items: [
          { to: '/reviewer', label: 'Review queue', icon: ClipboardCheck, end: true },
          { to: '/challenges', label: 'Marketplace', icon: Search },
        ],
      },
    ],
    recruiter: [
      {
        section: 'Recruitment',
        items: [
          { to: '/recruiter', label: 'Dashboard', icon: Gauge, end: true },
          { to: '/recruiter/pipeline', label: 'Pipeline', icon: KanbanSquare },
          { to: '/challenges', label: 'Marketplace', icon: Search },
        ],
      },
    ],
    admin: [
      {
        section: 'Platform',
        items: [
          { to: '/admin', label: 'Trust & Safety', icon: Shield, end: true },
          { to: '/challenges', label: 'Marketplace', icon: Search },
        ],
      },
    ],
  }
  return [...byRole[user.role], { section: 'Account', items: common }]
}
