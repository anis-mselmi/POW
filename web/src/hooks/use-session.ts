import { useMemo } from 'react'
import { useAppStore } from '@/store/app-store'
import { quizById } from '@/data/quizzes'
import { getEngineerChallengeState } from '@/lib/workflow'
import type { Challenge } from '@/types'

export function useCurrentUser() {
  const users = useAppStore((s) => s.users)
  const id = useAppStore((s) => s.currentUserId)
  return useMemo(() => users.find((u) => u.id === id), [users, id])
}

export function useCurrentEngineer() {
  const user = useCurrentUser()
  const engineers = useAppStore((s) => s.engineers)
  return useMemo(() => (user?.engineerId ? engineers.find((e) => e.id === user.engineerId) : undefined), [user, engineers])
}

export function useMyCompany() {
  const user = useCurrentUser()
  const companies = useAppStore((s) => s.companies)
  return useMemo(() => (user?.companyId ? companies.find((c) => c.id === user.companyId) : undefined), [user, companies])
}

export function useCompanyMap() {
  const companies = useAppStore((s) => s.companies)
  return useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies])
}

export function useEngineerMap() {
  const engineers = useAppStore((s) => s.engineers)
  return useMemo(() => new Map(engineers.map((e) => [e.id, e])), [engineers])
}

export function useChallengeMap() {
  const challenges = useAppStore((s) => s.challenges)
  return useMemo(() => new Map(challenges.map((c) => [c.id, c])), [challenges])
}

export function useMyNotifications() {
  const id = useAppStore((s) => s.currentUserId)
  const all = useAppStore((s) => s.notifications)
  return useMemo(() => all.filter((n) => n.userId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [all, id])
}

export function useApplicantCount() {
  const applications = useAppStore((s) => s.applications)
  return useMemo(() => {
    const counts = new Map<string, number>()
    applications.forEach((a) => counts.set(a.challengeId, (counts.get(a.challengeId) ?? 0) + 1))
    return (c: Challenge) => c.baseApplicants + (counts.get(c.id) ?? 0)
  }, [applications])
}

export function useChallengeState(challenge: Challenge | undefined, engineerId: string | undefined) {
  const applications = useAppStore((s) => s.applications)
  const attempts = useAppStore((s) => s.attempts)
  const submissions = useAppStore((s) => s.submissions)
  return useMemo(() => {
    if (!challenge || !engineerId) return undefined
    const quiz = quizById(challenge.quizId)
    if (!quiz) return undefined
    return getEngineerChallengeState(challenge, quiz, engineerId, { applications, attempts, submissions })
  }, [challenge, engineerId, applications, attempts, submissions])
}
