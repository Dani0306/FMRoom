import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  addToChannel,
  archiveChannel,
  ChannelActionFailed,
  createChannel,
  createdRow,
  CreateChannelFailed,
  joinChannel,
  joinedRow,
  JoinFailed,
  removeFromChannel,
  setChannelRole,
  updateChannel,
  type ChannelChanges,
  type NewChannel,
} from './api-writes.ts'
import type { BrowseChannel, MyChannel } from './api.ts'
import { browseQuery, myChannelsQuery } from './queries.ts'

// The channels mutations, loaded with what uses them, not with the app shell.

export { ChannelActionFailed, CreateChannelFailed, JoinFailed }
export type { ChannelActionErrorKind, ChannelChanges } from './api-writes.ts'
export type { CreateChannelErrorKind, NewChannel } from './api-writes.ts'

export function useCreateChannel() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (channel: NewChannel) => createChannel(channel),
    // Run or fail now: a channel created hours later, offline, would surprise its creator.
    networkMode: 'always',
    // Into the sidebar at once, as its admin; the live event's refetch then confirms it.
    onSuccess: (_result, channel) => {
      client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) => [createdRow(channel, new Date()), ...(list ?? [])])
    },
  })
}

export function useJoinChannel() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ channel, myId }: { channel: BrowseChannel; myId: string }) => joinChannel(channel.id, myId),
    networkMode: 'always',
    // Into my sidebar at once, out of Browse; the live event's refetch confirms both.
    onSuccess: (_result, { channel }) => {
      client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) => [joinedRow(channel, new Date()), ...(list ?? [])])
      client.setQueryData<BrowseChannel[]>(browseQuery.queryKey, (list) => list?.filter((row) => row.id !== channel.id))
    },
    // Archived or made private meanwhile: the list was wrong, ask again.
    onError: () => client.invalidateQueries({ queryKey: browseQuery.queryKey }),
  })
}

/** After any member or settings change: the panel's list and my sidebar ask again. */
function afterChange(client: ReturnType<typeof useQueryClient>, channelId: string) {
  void client.invalidateQueries({ queryKey: ['channels', channelId, 'members'] })
  void client.invalidateQueries({ queryKey: myChannelsQuery.queryKey })
}

export function useChannelActions(channelId: string) {
  const client = useQueryClient()
  const done = { networkMode: 'always' as const, onSuccess: () => afterChange(client, channelId) }
  return {
    add: useMutation({ mutationFn: (userId: string) => addToChannel(channelId, userId), ...done }),
    remove: useMutation({ mutationFn: (userId: string) => removeFromChannel(channelId, userId), ...done }),
    setRole: useMutation({
      mutationFn: ({ userId, role }: { userId: string; role: 'admin' | 'member' }) => setChannelRole(channelId, userId, role),
      ...done,
    }),
    update: useMutation({ mutationFn: (changes: ChannelChanges) => updateChannel(channelId, changes), ...done }),
    archive: useMutation({ mutationFn: () => archiveChannel(channelId), ...done }),
  }
}
