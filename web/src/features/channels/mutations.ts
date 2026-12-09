import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { Key } from '@/lib/i18n/index.ts'
import {
  addToChannel,
  archiveChannel,
  ChannelActionFailed,
  createChannel,
  createdRow,
  CreateChannelFailed,
  dmRow,
  joinChannel,
  joinedRow,
  JoinFailed,
  openDm,
  OpenDmFailed,
  removeFromChannel,
  setChannelRole,
  setNotify,
  updateChannel,
  type ChannelChanges,
  type NewChannel,
  type OpenDmErrorKind,
} from './api-writes.ts'
import type { BrowseChannel, MyChannel } from './api.ts'
import { applyNotify, browseQuery, myChannelsQuery } from './queries.ts'

// The channels mutations, loaded with what uses them, not with the app shell.

export { ChannelActionFailed, CreateChannelFailed, JoinFailed, OpenDmFailed }
export type { OpenDmErrorKind }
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

/** What a failed start says. */
export const openDmError: Record<OpenDmErrorKind, Key> = {
  not_active: 'dm.error.not_active',
  network: 'auth.error.network',
  unknown: 'admin.error.unknown',
}

/** The direct message with this person, if my sidebar's cache already holds it. */
export function knownDm(list: MyChannel[] | undefined, personId: string): string | null {
  return list?.find((channel) => channel.kind === 'dm' && channel.dm_user_id === personId)?.id ?? null
}

/**
 * Opens the direct message with a person: at once from the cache when it is known (no request),
 * else through open_dm(), written into the sidebar's cache. Then the conversation, its heading
 * focused. Resolves with the kind of failure, or null once there.
 */
export function useOpenDm() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const mutation = useMutation({
    mutationFn: (personId: string) => openDm(personId),
    // Run or fail now, like every press that changes something.
    networkMode: 'always',
    onSuccess: (id, personId) => {
      client.setQueryData<MyChannel[]>(myChannelsQuery.queryKey, (list) =>
        list?.some((channel) => channel.id === id) ? list : [dmRow(id, personId, new Date()), ...(list ?? [])],
      )
    },
  })

  /** `leaving` runs once the conversation is known, just before going there (close what opened it). */
  async function open(personId: string, leaving?: () => void): Promise<OpenDmErrorKind | null> {
    let id = knownDm(client.getQueryData<MyChannel[]>(myChannelsQuery.queryKey), personId)
    if (!id) {
      try {
        id = await mutation.mutateAsync(personId)
      } catch (error) {
        return error instanceof OpenDmFailed ? error.kind : 'unknown'
      }
    }
    leaving?.()
    await navigate({ to: '/c/$channelId', params: { channelId: id } })
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-channel-heading]')?.focus())
    return null
  }

  return { open, pendingId: mutation.isPending ? (mutation.variables ?? null) : null }
}

export type NotifyLevel = 'all' | 'mentions' | 'none'

/**
 * My notification level in a conversation (O3): the sidebar takes it at once, the database
 * stores it, my other devices hear `notify_changed`. A refusal puts the old level back. Run now
 * or fail: a choice kept offline and replayed later could undo a newer one made elsewhere.
 */
export function useSetNotify(channelId: string, myId: string | null) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (notify: NotifyLevel) => {
      if (!myId) throw new ChannelActionFailed('refused')
      await setNotify(channelId, myId, notify)
    },
    networkMode: 'always',
    onMutate: (notify) => {
      const before = client.getQueryData<MyChannel[]>(myChannelsQuery.queryKey)?.find((row) => row.id === channelId)?.notify
      applyNotify(client, channelId, notify)
      return { before }
    },
    onError: (_error, _notify, context) => {
      if (context?.before) applyNotify(client, channelId, context.before)
    },
  })
}
