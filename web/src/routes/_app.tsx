import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { useEffect } from 'react'
import { getAuthState } from '@/features/auth/api.ts'
import { startMembersLive, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { currentLocale, setLocale } from '@/lib/i18n/index.ts'
import { startRealtime, stopRealtime } from '@/lib/realtime.ts'

// Guards every page but the four sign-in ones. It decides what to SHOW; what data anyone
// gets is decided by the database's policies. Decided from the device at once, so offline
// is not signed out and nothing waits on the network (see getAuthState).
// C2 makes this layout the shell with the sidebar.
export const Route = createFileRoute('/_app')({
  beforeLoad: ({ location }) => {
    if (getAuthState() === 'signed-out') {
      throw redirect({ to: '/login', search: { redirect: location.href }, replace: true })
    }
  },
  component: AppShell,
})

function AppShell() {
  const client = useQueryClient()
  const { data: me } = useMyProfile()
  const active = me?.status === 'active'
  const locale = me?.locale

  // The directory: from the cache at once, then refreshed. Only active people can read it.
  useDirectory({ enabled: active })

  // The one socket, while an active person is in the app. Leaving the shell (sign-out) closes it.
  useEffect(() => {
    if (!active) return
    const stopMembers = startMembersLive(client)
    startRealtime()
    return () => {
      stopMembers()
      stopRealtime()
    }
  }, [active, client])

  // The language follows the person: the one in the profile wins on every device.
  useEffect(() => {
    if (locale && locale !== currentLocale()) void setLocale(locale)
  }, [locale])

  return <Outlet />
}
