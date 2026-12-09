import { createRootRoute, Link, Outlet, useRouter } from '@tanstack/react-router'
import { lazy, Suspense, useEffect } from 'react'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { TooltipProvider } from '@/components/ui/Tooltip.tsx'
import { UpdatePrompt } from '@/components/UpdatePrompt.tsx'
import { onAuthEvent, takeDeliberateSignOut } from '@/features/auth/api.ts'
import { useT } from '@/lib/i18n/index.ts'

// Toasts are drawn by a lazy chunk: nothing needs them before the first screen is up.
const Toaster = lazy(() => import('@/components/ui/Toast.tsx'))

export const Route = createRootRoute({ component: Root, notFoundComponent: NotFound })

function Root() {
  const router = useRouter()

  // When the session ends: this tab's own Sign out goes to a plain /login; a removal (A6) to
  // /login with its message; any other end
  // (sign-out in another tab, a refresh refused for good) re-runs the guards, which send the
  // person to /login and keep the page they were on.
  useEffect(
    () =>
      onAuthEvent((event) => {
        if (event !== 'SIGNED_OUT') return
        const reason = takeDeliberateSignOut()
        if (reason === 'removed') void router.navigate({ to: '/login', search: { reason: 'removed' }, replace: true })
        else if (reason === 'plain') void router.navigate({ to: '/login', replace: true })
        else void router.invalidate()
      }),
    [router],
  )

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
    <PagePlaceholder title={t('page.notFound')} back={false}>
      <Link to="/" className="mt-4 inline-block">
        {t('page.goHome')}
      </Link>
    </PagePlaceholder>
  )
}
