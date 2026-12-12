import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { getAuthState } from '@/features/auth/api.ts'
import { signOutRevoked, watchAccess } from '@/features/auth/access.ts'
import { Sidebar, type SidebarPage } from '@/features/channels/components/Sidebar.tsx'
import { startChannelsLive, unreadTotal, useChannelTopics, useMyChannels, useOtherChannels } from '@/features/channels/queries.ts'
import { sidebarRows, topicsToJoin } from '@/features/channels/sidebar.ts'
import { resendFailed } from '@/features/messages/mutations.ts'
import { startMessagesResync, useMessageTopics, useRestoreOutbox } from '@/features/messages/queries.ts'
import { avatarUrl, startMembersLive, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useOpenFromWorker } from '@/features/notifications/open-from-worker.ts'
import { useTaskTopics } from '@/features/tasks/queries.ts'
import { setBadge } from '@/lib/badge.ts'
import { cx } from '@/lib/cx.ts'
import { currentLocale, setLocale } from '@/lib/i18n/index.ts'
import { startRealtime, stopRealtime } from '@/lib/realtime.ts'
import { SHELL_ATTRIBUTE } from '@/lib/viewport.ts'

// Guards every page but the four sign-in ones. It decides what to SHOW; what data anyone
// gets is decided by the database's policies. Decided from the device at once, so offline
// is not signed out and nothing waits on the network (see getAuthState).
// It is also the shell: the sidebar beside the page from 768 px, one pane at a time below.
// "Crear canal" loads the first time the "+" is pressed: nothing of it is in the first screen.
const CreateChannel = lazy(() => import('@/features/channels/create-channel.tsx'))
// "Nuevo mensaje directo" likewise, on the first press of its "+" (M3).
const StartDm = lazy(() => import('@/features/channels/start-dm.tsx'))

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
  const myId = active ? me.id : null
  const locale = me?.locale

  // The directory and my channels: from the cache at once, then refreshed. Only active people.
  const { data: directory } = useDirectory({ enabled: active })
  const { data: channels, isPending: channelsPending } = useMyChannels({ enabled: active })
  useChannelTopics(client, channels, active)
  // New and changed messages on the same topics (at most 90, C2); unsent messages from before a
  // reload are shown as not sent, and sent again when the connection comes back.
  useMessageTopics(client, channels ? topicsToJoin(channels) : [], active, myId)
  // Task changes on the same topics (O6): the conversations' task lists and mine stay current.
  useTaskTopics(client, channels ? topicsToJoin(channels) : [], active, myId)
  useRestoreOutbox(client)
  // A pressed notification opens its conversation here; a device with notifications on keeps them (O4).
  useOpenFromWorker(myId)
  // The app's icon shows what is unread, where the device allows it (O1).
  const total = unreadTotal(channels)
  useEffect(() => {
    if (active) setBadge(total)
  }, [active, total])
  useEffect(() => {
    const back = () => resendFailed(client)
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [client])

  // The one socket, while an active person is in the app. Leaving the shell (sign-out) closes it.
  useEffect(() => {
    if (!myId) return
    const stopMembers = startMembersLive(client)
    const stopAccess = watchAccess(myId)
    const stopChannels = startChannelsLive(client, myId)
    const stopMessages = startMessagesResync(client)
    startRealtime()
    return () => {
      stopMessages()
      stopMembers()
      stopAccess()
      stopChannels()
      stopRealtime()
    }
  }, [myId, client])

  // Removed while this tab was away from the `access_revoked` event (asleep, offline): my profile,
  // refetched on return, comes back unreadable, or the directory says "removed". Leave the same way.
  // Only with a session still here: a sign-out in another tab also empties the profile, and
  // that is a sign-out, not a removal.
  // An invited person (032: their first sign-in, or after an admin's reset) has one page to go
  // to: choosing their own password. Reset while this tab was active: leave like a removal, saying why.
  const wasActive = useRef(false)
  const navigate = useNavigate()
  useEffect(() => {
    if (me?.status === 'active') wasActive.current = true
    else if (wasActive.current && getAuthState() === 'signed-in' && (me === null || me?.status === 'removed')) {
      void signOutRevoked()
    } else if (me?.status === 'invited') {
      if (wasActive.current) void signOutRevoked('reset')
      else void navigate({ to: '/set-password', replace: true })
    }
  }, [me, navigate])

  // The shell never scrolls itself; while it is up, a page iOS slides to show a field goes back (P2).
  useEffect(() => {
    document.documentElement.setAttribute(SHELL_ATTRIBUTE, '')
    return () => document.documentElement.removeAttribute(SHELL_ATTRIBUTE)
  }, [])

  // The language follows the person: the one in the profile wins on every device.
  useEffect(() => {
    if (locale && locale !== currentLocale()) void setLocale(locale)
  }, [locale])

  // Opened once, kept mounted (its closing motion plays); a new key starts each opening empty.
  const [create, setCreate] = useState({ open: false, key: 0, loaded: false })
  const createButton = useRef<HTMLButtonElement>(null)
  const [startDm, setStartDm] = useState({ open: false, key: 0, loaded: false })
  const startDmButton = useRef<HTMLButtonElement>(null)

  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // On a phone, /channels is the list (the sidebar fills the screen); every other address is its page.
  const listOnly = pathname === '/channels'
  const currentChannelId = pathname.startsWith('/c/') ? pathname.slice(3) : null
  const currentPage: SidebarPage = pathname === '/browse' ? 'browse' : pathname === '/tasks' ? 'tasks' : pathname === '/settings' ? 'settings' : null
  const nameOf = (personId: string) => directory?.find((person) => person.id === personId)?.display_name ?? ''
  const rows = sidebarRows(channels ?? [], nameOf, currentChannelId)
  // The first admin's "Otros canales" (A9): one more request, for them alone.
  const { data: others } = useOtherChannels(active && me?.founder === true)
  const otherRows = (others ?? [])
    .filter((channel) => channel.archived_at === null)
    .map((channel) => ({ id: channel.id, name: channel.name ?? '', kind: channel.kind, personId: null, unread: 0, mentions: 0, muted: false }))

  // On its way to /set-password: nothing of the app is drawn for an invited person.
  if (me?.status === 'invited') return null

  return (
    <div className="safe-x safe-top flex h-(--app-height) overflow-hidden">
      <div className={cx(listOnly ? 'flex w-full' : 'hidden', 'md:flex md:w-(--sidebar-width) md:shrink-0')}>
        <Sidebar
          channels={rows.channels}
          directMessages={rows.directMessages}
          otherChannels={otherRows}
          loading={channels === undefined && channelsPending}
          currentChannelId={currentChannelId}
          currentPage={currentPage}
          me={me && me.status === 'active' ? { id: me.id, name: me.display_name ?? '', avatarUrl: avatarUrl(me.avatar_path) } : null}
          avatarUrlOf={(personId) => avatarUrl(directory?.find((person) => person.id === personId)?.avatar_path ?? null)}
          onCreateChannel={() => setCreate((state) => ({ open: true, key: state.key + 1, loaded: true }))}
          createButtonRef={createButton}
          onStartDm={() => setStartDm((state) => ({ open: true, key: state.key + 1, loaded: true }))}
          startDmButtonRef={startDmButton}
        />
      </div>
      <div className={cx(listOnly ? 'hidden md:flex' : 'flex', 'safe-bottom min-w-0 flex-1 flex-col overflow-y-auto')}>
        <Outlet />
      </div>
      {create.loaded ? (
        <Suspense fallback={null}>
          <CreateChannel
            key={create.key}
            open={create.open}
            onOpenChange={(open) => setCreate((state) => ({ ...state, open }))}
            returnFocus={createButton}
          />
        </Suspense>
      ) : null}
      {startDm.loaded ? (
        <Suspense fallback={null}>
          <StartDm
            key={startDm.key}
            open={startDm.open}
            onOpenChange={(open) => setStartDm((state) => ({ ...state, open }))}
            returnFocus={startDmButton}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
