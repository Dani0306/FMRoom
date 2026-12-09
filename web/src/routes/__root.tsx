import { createRootRoute, Link, Outlet } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { TooltipProvider } from '@/components/ui/Tooltip.tsx'
import { UpdatePrompt } from '@/components/UpdatePrompt.tsx'
import { useT } from '@/lib/i18n/index.ts'

// Toasts are drawn by a lazy chunk: nothing needs them before the first screen is up.
const Toaster = lazy(() => import('@/components/ui/Toast.tsx'))

export const Route = createRootRoute({ component: Root, notFoundComponent: NotFound })

function Root() {
  return (
    <TooltipProvider>
      <UpdatePrompt />
      <Outlet />
      <Suspense fallback={null}>
        <Toaster />
      </Suspense>
    </TooltipProvider>
  )
}

function NotFound() {
  const t = useT()
  return (
    <PagePlaceholder title={t('page.notFound')}>
      <Link to="/" className="mt-4 inline-block">
        {t('page.goHome')}
      </Link>
    </PagePlaceholder>
  )
}
