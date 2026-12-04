import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, RouterProvider, ScrollRestoration, Outlet } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { BareLayout, PublicLayout } from '@/components/layout/PublicLayout'
import { RequireAuth, RequireRole } from '@/components/layout/Guards'
import { useApplyTheme } from '@/hooks/use-theme'
import { useEffect } from 'react'
import { useLiveSession } from '@/services/live-session'
import { syncStoreUser, useMe } from '@/api/session'
import type { Role } from '@/types'

const LandingPage = lazy(() => import('@/pages/landing/LandingPage'))
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'))
const RoleSelectPage = lazy(() => import('@/pages/auth/RoleSelectPage'))
const EngineerDashboard = lazy(() => import('@/pages/engineer/EngineerDashboard'))
const ProfilePage = lazy(() => import('@/pages/engineer/ProfilePage'))
const MyCertificatesPage = lazy(() => import('@/pages/engineer/MyCertificatesPage'))
const RecruitmentStatusPage = lazy(() => import('@/pages/engineer/RecruitmentStatusPage'))
const IntegrationsPage = lazy(() => import('@/pages/engineer/IntegrationsPage'))
const MarketplacePage = lazy(() => import('@/pages/challenges/MarketplacePage'))
const ChallengeDetailsPage = lazy(() => import('@/pages/challenges/ChallengeDetailsPage'))
const CompanyProfilePage = lazy(() => import('@/pages/challenges/CompanyProfilePage'))
const QuizPage = lazy(() => import('@/pages/quiz/QuizPage'))
const QuizResultsPage = lazy(() => import('@/pages/quiz/QuizResultsPage'))
const WorkspacePage = lazy(() => import('@/pages/workspace/WorkspacePage'))
const SubmissionPage = lazy(() => import('@/pages/workspace/SubmissionPage'))
const CompanyDashboard = lazy(() => import('@/pages/company/CompanyDashboard'))
const ManageChallengesPage = lazy(() => import('@/pages/company/ManageChallengesPage'))
const ChallengeFormPage = lazy(() => import('@/pages/company/ChallengeFormPage'))
const ReviewerDashboard = lazy(() => import('@/pages/reviewer/ReviewerDashboard'))
const EvaluationPage = lazy(() => import('@/pages/reviewer/EvaluationPage'))
const CertificateViewerPage = lazy(() => import('@/pages/certificates/CertificateViewerPage'))
const VerifyPage = lazy(() => import('@/pages/certificates/VerifyPage'))
const PortfolioPage = lazy(() => import('@/pages/portfolio/PortfolioPage'))
const RecruiterDashboard = lazy(() => import('@/pages/recruiter/RecruiterDashboard'))
const PipelinePage = lazy(() => import('@/pages/recruiter/PipelinePage'))
const NotificationsPage = lazy(() => import('@/pages/account/NotificationsPage'))
const SettingsPage = lazy(() => import('@/pages/account/SettingsPage'))
const AdminDashboard = lazy(() => import('@/pages/admin/AdminDashboard'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))
const LiveAccountPage = lazy(() => import('@/pages/account/LiveAccountPage'))
const CompanyVerificationPage = lazy(() => import('@/pages/company/CompanyVerificationPage'))

function PageFallback() {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status" aria-label="Loading">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function Root() {
  useApplyTheme()
  const init = useLiveSession((s) => s.init)
  useEffect(() => {
    void init()
  }, [init])
  const me = useMe()
  useEffect(() => {
    if (me.isSuccess) syncStoreUser(me.data)
  }, [me.isSuccess, me.data])
  return (
    <>
      <ScrollRestoration />
      <Suspense fallback={<PageFallback />}>
        <Outlet />
      </Suspense>
    </>
  )
}

const role = (roles: Role[], el: ReactNode) => <RequireRole roles={roles}>{el}</RequireRole>
const auth = (el: ReactNode) => <RequireAuth>{el}</RequireAuth>

const routes = [
  {
    element: <Root />,
    children: [
      { element: <PublicLayout />, children: [{ path: '/', element: <LandingPage /> }] },
      {
        element: <BareLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/select-role', element: <RoleSelectPage /> },
          { path: '/verify/:certificateId', element: <VerifyPage /> },
          { path: '/portfolio/:engineerId', element: <PortfolioPage /> },
        ],
      },
      {
        element: <AppShell />,
        children: [
          { path: '/engineer', element: role(['engineer'], <EngineerDashboard />) },
          { path: '/engineer/profile', element: role(['engineer'], <ProfilePage />) },
          { path: '/challenges', element: auth(<MarketplacePage />) },
          { path: '/challenges/:id', element: auth(<ChallengeDetailsPage />) },
          { path: '/companies/:id', element: auth(<CompanyProfilePage />) },
          { path: '/quiz/:challengeId', element: role(['engineer'], <QuizPage />) },
          { path: '/quiz/:challengeId/results', element: role(['engineer'], <QuizResultsPage />) },
          { path: '/workspace/:challengeId', element: role(['engineer'], <WorkspacePage />) },
          { path: '/workspace/:challengeId/submit', element: role(['engineer'], <SubmissionPage />) },
          { path: '/certificates', element: role(['engineer'], <MyCertificatesPage />) },
          { path: '/certificates/:id', element: auth(<CertificateViewerPage />) },
          { path: '/recruitment', element: role(['engineer'], <RecruitmentStatusPage />) },
          { path: '/integrations', element: role(['engineer'], <IntegrationsPage />) },
          { path: '/company', element: role(['company'], <CompanyDashboard />) },
          { path: '/company/challenges', element: role(['company'], <ManageChallengesPage />) },
          { path: '/company/challenges/new', element: role(['company'], <ChallengeFormPage />) },
          { path: '/company/challenges/:id/edit', element: role(['company'], <ChallengeFormPage />) },
          { path: '/reviewer', element: role(['reviewer'], <ReviewerDashboard />) },
          { path: '/reviewer/submissions/:id', element: role(['reviewer'], <EvaluationPage />) },
          { path: '/recruiter', element: role(['recruiter'], <RecruiterDashboard />) },
          { path: '/recruiter/pipeline', element: role(['recruiter', 'company'], <PipelinePage />) },
          { path: '/admin', element: role(['admin'], <AdminDashboard />) },
          { path: '/notifications', element: auth(<NotificationsPage />) },
          { path: '/settings', element: auth(<SettingsPage />) },
          { path: '/account', element: auth(<LiveAccountPage />) },
          { path: '/company/verification', element: role(['company'], <CompanyVerificationPage />) },
        ],
      },
      { element: <BareLayout />, children: [{ path: '*', element: <NotFoundPage /> }] },
    ],
  },
]

const router = createBrowserRouter(routes)

export default function App() {
  return <RouterProvider router={router} />
}
