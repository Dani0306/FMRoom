import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createChannel, createdRow, CreateChannelFailed, type NewChannel } from './api-writes.ts'
import type { MyChannel } from './api.ts'
import { myChannelsQuery } from './queries.ts'

// The channels mutations, loaded with what uses them, not with the app shell.

export { CreateChannelFailed }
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
