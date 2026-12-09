import { createFileRoute, redirect } from '@tanstack/react-router'
import { getAuthState } from '@/features/auth/api.ts'

// Guards every page but the four sign-in ones. It decides what to SHOW; what data anyone
// gets is decided by the database's policies. Decided from the device at once, so offline
// is not signed out and nothing waits on the network (see getAuthState).
// C2 makes this layout the shell with the sidebar; for now it only renders its page.
export const Route = createFileRoute('/_app')({
  beforeLoad: ({ location }) => {
    if (getAuthState() === 'signed-out') {
      throw redirect({ to: '/login', search: { redirect: location.href }, replace: true })
    }
  },
})
