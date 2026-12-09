import { createRootRoute, Outlet } from '@tanstack/react-router'
import { UpdatePrompt } from '@/components/UpdatePrompt.tsx'

export const Route = createRootRoute({ component: Root })

function Root() {
  return (
    <>
      <UpdatePrompt />
      <Outlet />
    </>
  )
}
