import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { listen, onResync } from '@/lib/realtime.ts'
import { getBrowse, getChannelMembers, getMyChannels, type BrowseChannel, type ChannelMember, type MyChannel } from './api.ts'
import { topicsToJoin } from './sidebar.ts'

export type { BrowseChannel, ChannelMember, MyChannel }

// Painted from the device at once (the persisted cache), then refreshed by one request.
// Fresh for 30 s: the focus event that comes with opening or reloading the page must not ask a
// second time (budget 8). Live events and reconnects invalidate it whatever its age.
export const myChannelsQuery = queryOptions({ queryKey: ['channels', 'mine'], queryFn: getMyChannels, staleTime: 30_000 })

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
const refresh = (client: QueryClient) =>
  void client.invalidateQueries({ queryKey: myChannelsQuery.queryKey }, { cancelRefetch: false })

/** The sidebar asks again (a message was edited or deleted: its preview may have been that one, M4). */
export const refreshMyChannels = refresh

/** My own topic says I was added, removed or given a role; a reconnect may have missed it. */
export function startChannelsLive(client: QueryClient, myId: string): () => void {
  const stopMembership = listen(`user:${myId}`, 'membership_changed', () => refresh(client))
  const stopResync = onResync(() => refresh(client))
  return () => {
    stopMembership()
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
 * once, so the list reorders without asking the server (messages feature, M2).
 */
export function noteMessage(
  client: QueryClient,
  message: { channel_id: string; body: string; author_id: string | null; created_at: string; deleted_at: string | null },
): void {
  if (message.deleted_at) return
  client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) =>
    list?.map((channel) =>
      channel.id === message.channel_id
        ? { ...channel, last_message_at: message.created_at, last_message_preview: message.body.slice(0, 140), last_message_author_id: message.author_id }
        : channel,
    ),
  )
}
