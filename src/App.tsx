import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { ErrorScreen, LoadingScreen, MobileNav, Sidebar, TopBar } from '@/components/app-shell'
import AttendancePage from '@/pages/attendance'
import ExceptionsPage from '@/pages/exceptions'
import OverviewPage from '@/pages/overview'
import PayrollPage from '@/pages/payroll'
import RulesPage from '@/pages/rules'
import { useAppState } from '@/lib/state'

function Shell() {
  const { state, error, isLoading, refresh } = useAppState()
  const pathname = useLocation().pathname
  const isRulesPage = pathname === '/rules'
  const isExceptionsPage = pathname === '/exceptions'

  if (isLoading) return <LoadingScreen />
  if (error || !state) return <ErrorScreen message={error instanceof Error ? error.message : undefined} onRetry={refresh} />

  return (
    <div className="min-h-screen bg-sidebar text-foreground">
      <Sidebar state={state} />
      <div className="flex min-h-screen flex-col lg:ml-72 lg:h-screen">
        <TopBar state={state} />
        <MobileNav state={state} />
        <div className="flex flex-1 flex-col lg:min-h-0 lg:px-1 lg:pt-3 lg:pb-3">
          <div className="flex flex-1 flex-col bg-background lg:min-h-0 lg:overflow-y-auto lg:overscroll-y-contain lg:rounded-2xl">
            <main
              className={
                isRulesPage
                  ? 'mx-auto w-full max-w-6xl shrink-0 px-5 pt-4 pb-16 sm:px-10 sm:pt-5 lg:px-38 lg:pt-6 xl:px-46 2xl:px-54'
                  : isExceptionsPage
                    ? 'flex w-full shrink-0 grow flex-col px-4 pt-1 sm:px-6 sm:pt-3 lg:px-10 lg:pt-5'
                    : 'w-full shrink-0 px-4 pt-1 pb-16 sm:px-6 sm:pt-3 lg:px-10 lg:pt-5'
              }
            >
              <Outlet />
            </main>
          </div>
        </div>
      </div>
      <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { fontFamily: 'inherit' } }} />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<OverviewPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="exceptions" element={<ExceptionsPage />} />
          <Route path="payroll" element={<PayrollPage />} />
          <Route path="rules" element={<RulesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
