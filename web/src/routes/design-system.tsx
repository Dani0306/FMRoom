import { createFileRoute, notFound } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// Development only. In a production build `import.meta.env.DEV` is false, so the lazy import
// below is removed as dead code and the route answers "not found".
const Showcase = import.meta.env.DEV ? lazy(() => import('@/features/design-system/Showcase.tsx')) : null

export const Route = createFileRoute('/design-system')({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  component: DesignSystemPage,
})

function DesignSystemPage() {
  return Showcase ? (
    <Suspense>
      <Showcase />
    </Suspense>
  ) : null
}
