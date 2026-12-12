import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { listen, onResync } from '@/lib/realtime.ts'
import { getBrowse, getChannelMembers, getMyChannels, getOtherChannels, markRead, type BrowseChannel, type ChannelMember, type MyChannel } from './api.ts'
import { topicsToJoin } from './sidebar.ts'

export type { BrowseChannel, ChannelMember, MyChannel }

// Painted from the device at once (the persisted cache), then refreshed by one request.
// Fresh for 30 s: the focus event that comes with opening or reloading the page must not ask a
// second time (budget 8). Live events and reconnects invalidate it whatever its age.
export const myChannelsQuery = queryOptions({ queryKey: ['channels', 'mine'], queryFn: getMyChannels, staleTime: 30_000 })

// The first admin's "Otros canales" (A9): asked only for them, refreshed with my channels.
export const otherChannelsQuery = queryOptions({ queryKey: ['channels', 'others'], queryFn: getOtherChannels, staleTime: 30_000 })

export function useOtherChannels(enabled: boolean) {
  return useQuery({ ...otherChannelsQuery, enabled })
}

// Browse: asked again each time it opens and on return to the tab; not live.
export const browseQuery = queryOptions({ queryKey: ['channels', 'browse'], queryFn: getBrowse })

export function useBrowse() {
  return useQuery(browseQuery)
}

/** Who is in a channel: asked when its member panel opens, refreshed by `channel_changed`. */
export const channelMembersQuery = (channelId: string) =>
  queryOptions({ queryKey: ['channels', channelId, 'members'], queryFn: () => getChannelMembers(channelId) })

export function useChannelMembers(channelId: string, enabled: boolean) {
  return useQuery({ ...channelMembersQuery(channelId), enabled })
}

export function useMyChannels(options: { enabled?: boolean } = {}) {
  return useQuery({ ...myChannelsQuery, enabled: options.enabled ?? true })
}

// A burst of events asks once: a refetch already on its way is joined, not restarted.
// Mine and, for the first admin, their others (A9: joining or leaving moves a channel between them).
const refresh = (client: QueryClient) =>
  void client.invalidateQueries(
    { queryKey: ['channels'], predicate: (query) => query.queryKey[1] === 'mine' || query.queryKey[1] === 'others' },
    { cancelRefetch: false },
  )

/** The sidebar asks again (a message was edited or deleted: its preview may have been that one, M4). */
export const refreshMyChannels = refresh

/** My own topic says I was added, removed or given a role; a reconnect may have missed it. */
export function startChannelsLive(client: QueryClient, myId: string): () => void {
  const stopMembership = listen(`user:${myId}`, 'membership_changed', () => refresh(client))
  // What I read on another of my devices (O1).
  const stopRead = listen(`user:${myId}`, 'read_changed', (payload) => {
    const read = payload as { channel_id?: unknown; last_read_at?: unknown }
    if (typeof read.channel_id === 'string' && typeof read.last_read_at === 'string') applyRead(client, read.channel_id, read.last_read_at)
  })
  // A notification level I chose on another of my devices (O3).
  const stopNotify = listen(`user:${myId}`, 'notify_changed', (payload) => {
    const changed = payload as { channel_id?: unknown; notify?: unknown }
    if (typeof changed.channel_id === 'string' && isNotifyLevel(changed.notify)) applyNotify(client, changed.channel_id, changed.notify)
  })
  const stopResync = onResync(() => refresh(client))
  return () => {
    stopMembership()
    stopRead()
    stopNotify()
    stopResync()
  }
}

/**
 * Joins the topics of my most recently active channels (at most 90: Realtime allows 100 per
 * connection) for `channel_changed`. Only the difference is joined or left: a new message that
 * reorders the list must not make the socket leave and rejoin every topic. M2 adds messages here.
 */
export function useChannelTopics(client: QueryClient, channels: MyChannel[] | undefined, enabled: boolean) {
  const joined = useRef(new Map<string, () => void>())
  // Sorted, so a new order with the same channels is the same key and changes nothing.
  const key = enabled && channels ? topicsToJoin(channels).sort().join(',') : ''

  useEffect(() => {
    const wanted = new Set(key ? key.split(',') : [])
    for (const [id, stop] of joined.current) {
      if (!wanted.has(id)) {
        stop()
        joined.current.delete(id)
      }
    }
    for (const id of wanted) {
      if (!joined.current.has(id)) {
        joined.current.set(
          id,
          listen(`channel:${id}`, 'channel_changed', () => {
            refresh(client)
            // An open member panel follows too (only fetched if it is on screen).
            void client.invalidateQueries({ queryKey: ['channels', id, 'members'] }, { cancelRefetch: false })
          }),
        )
      }
    }
  }, [key, client])

  // Leaving the shell (sign-out) stops them all.
  useEffect(() => {
    const current = joined.current
    return () => {
      for (const stop of current.values()) stop()
      current.clear()
    }
  }, [])
}

/**
 * A message arrived live: its channel's row in the sidebar takes the preview, author and time at
 * once, so the list reorders without asking the server (messages feature, M2); someone else's,
 * newer than my read marker, raises the unread count (O1).
 */
export function noteMessage(
  client: QueryClient,
  message: { channel_id: string; body: string; author_id: string | null; created_at: string; deleted_at: string | null; mentions?: string[]; kind?: string },
  myId: string | null = null,
): void {
  // A notice (O7, C6) is quiet: it never moves the row, its preview or its counts.
  if (message.deleted_at || (message.kind !== undefined && message.kind !== 'text')) return
  client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) =>
    list?.map((channel) => {
      if (channel.id !== message.channel_id) return channel
      const unread = message.author_id !== myId && Date.parse(message.created_at) > Date.parse(channel.last_read_at)
      return {
        ...channel,
        last_message_at: message.created_at,
        last_message_preview: message.body.slice(0, 140),
        last_message_author_id: message.author_id,
        unread_count: unread ? Math.min(channel.unread_count + 1, 100) : channel.unread_count,
        // And one that mentions me raises the mention count too (O2).
        mention_count: unread && myId && message.mentions?.includes(myId) ? Math.min(channel.mention_count + 1, 100) : channel.mention_count,
      }
    }),
  )
}

/**
 * I read a conversation, here or on another of my devices (`read_changed`, O1): the row takes the
 * new marker; read up to its newest message, nothing is unread; otherwise it asks once.
 */
export function applyRead(client: QueryClient, channelId: string, lastReadAt: string): void {
  let unsure = false
  client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) =>
    list?.map((channel) => {
      if (channel.id !== channelId || Date.parse(lastReadAt) <= Date.parse(channel.last_read_at)) return channel
      const caughtUp = !channel.last_message_at || Date.parse(lastReadAt) >= Date.parse(channel.last_message_at)
      if (!caughtUp) unsure = true
      return {
        ...channel,
        last_read_at: lastReadAt,
        unread_count: caughtUp ? 0 : channel.unread_count,
        mention_count: caughtUp ? 0 : channel.mention_count,
      }
    }),
  )
  if (unsure) refresh(client)
}

const notifyLevels = ['all', 'mentions', 'none'] as const

function isNotifyLevel(value: unknown): value is MyChannel['notify'] {
  return typeof value === 'string' && (notifyLevels as readonly string[]).includes(value)
}

/** My level in one conversation changed, here or on another of my devices (O3): that row only. */
export function applyNotify(client: QueryClient, channelId: string, notify: MyChannel['notify']): void {
  client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) =>
    list?.map((channel) => (channel.id === channelId && channel.notify !== notify ? { ...channel, notify } : channel)),
  )
}

/** The unread total for the app's icon: every conversation's, but those I muted (O3) or archived. */
export function unreadTotal(channels: MyChannel[] | undefined): number {
  return (channels ?? []).reduce((total, channel) => (channel.notify === 'none' || channel.archived_at ? total : total + channel.unread_count), 0)
}

/**
 * I have seen a conversation's newest message (O1): if it is newer than my read marker, the count
 * clears here at once, then the database moves my marker to that message's own (server) time and
 * my other devices hear it. Says whether anything was to be read; rejects if it was not stored.
 */
export async function readThrough(client: QueryClient, channelId: string, through: string): Promise<boolean> {
  const row = client.getQueryData<MyChannel[]>(myChannelsQuery.queryKey)?.find((channel) => channel.id === channelId)
  if (!row || Date.parse(through) <= Date.parse(row.last_read_at)) return false
  applyRead(client, channelId, through)
  applyRead(client, channelId, await markRead(channelId, through))
  return true
}
