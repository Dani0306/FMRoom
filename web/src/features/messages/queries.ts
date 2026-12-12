import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery, useIsRestoring, useQuery, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { noteMessage, refreshMyChannels } from '@/features/channels/queries.ts'
import { listen, onResync } from '@/lib/realtime.ts'
import { getPage, getThrough, isNotice, PAGE_SIZE, signFiles, type Cursor, type Message, type Reaction } from './api.ts'
import { hasMessage, restoredOutbox, withMessage, withOlderPages, withReactions, type InfinitePages, type OutboxEntry } from './thread.ts'

export type { Message, OutboxEntry }

/** A conversation: pages of 50, newest first, older ones on demand (1,000 kept in memory). */
export const messagesQuery = (channelId: string) =>
  infiniteQueryOptions({
    queryKey: ['messages', channelId],
    queryFn: ({ pageParam }) => getPage(channelId, pageParam),
    initialPageParam: null as Cursor | null,
    getNextPageParam: (last: Message[]): Cursor | undefined => {
      const oldest = last.at(-1)
      return last.length === PAGE_SIZE && oldest ? { created_at: oldest.created_at, id: oldest.id } : undefined
    },
    maxPages: 20,
    staleTime: 30_000,
  })

export function useMessages(channelId: string, enabled: boolean) {
  return useInfiniteQuery({ ...messagesQuery(channelId), enabled })
}

/**
 * Makes sure a quoted original is in the conversation's cache: there already, or fetched with
 * everything between it and the oldest loaded message in one request (M5). Says whether it is
 * there now ('tooFar' past 1,000 messages; 'missing' when it cannot be read).
 */
export async function loadThrough(client: QueryClient, channelId: string, messageId: string): Promise<'here' | 'tooFar' | 'missing'> {
  const key = messagesQuery(channelId).queryKey
  const data = client.getQueryData<InfinitePages>(key)
  if (!data) return 'missing'
  if (hasMessage(data, messageId)) return 'here'
  const oldest = data.pages.at(-1)?.at(-1)
  if (!oldest) return 'missing'
  const rows = await getThrough(channelId, { created_at: oldest.created_at, id: oldest.id }, messageId)
  if (rows.length === 0) return 'missing'
  // Appended only below the message the request started from: if another load (a second press,
  // or React running an effect twice) got there first, these rows are already in (O5 found it).
  client.setQueryData<InfinitePages>(key, (current) =>
    current && current.pages.at(-1)?.at(-1)?.id === oldest.id ? withOlderPages(current, rows, PAGE_SIZE) : current,
  )
  return rows.some((row) => row.id === messageId) ? 'here' : 'tooFar'
}

// --- The outbox: my sends the server has not confirmed, persisted with the cache ---

export const OUTBOX_KEY = ['messages', 'outbox'] as const

export function readOutbox(client: QueryClient): OutboxEntry[] {
  return client.getQueryData<OutboxEntry[]>(OUTBOX_KEY) ?? []
}

export function writeOutbox(client: QueryClient, update: (outbox: OutboxEntry[]) => OutboxEntry[]): void {
  client.setQueryData<OutboxEntry[]>(OUTBOX_KEY, (outbox) => update(outbox ?? []))
}

/**
 * The outbox as a query, so the list re-renders when it changes. It never asks the server. No
 * `initialData`: an empty outbox made before the device's copy is read back would be newer than
 * that copy, and restoring keeps the newer one, so a message waiting to be sent would be lost.
 */
export function useOutbox(client: QueryClient): OutboxEntry[] {
  const { data } = useQuery({
    queryKey: OUTBOX_KEY,
    queryFn: () => readOutbox(client),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })
  return data ?? []
}

/**
 * Once the device's copy is back: sends that were on their way when the page went away become
 * "No enviado". Not before: writing the outbox first would make it newer than the copy (see above).
 */
export function useRestoreOutbox(client: QueryClient) {
  const restoring = useIsRestoring()
  const done = useRef(false)
  useEffect(() => {
    if (restoring || done.current) return
    done.current = true
    writeOutbox(client, restoredOutbox)
  }, [client, restoring])
}

/** A message's reactions (M9) into its conversation, from a toggle here or reaction_changed. */
export function applyReactions(client: QueryClient, channelId: string, messageId: string, reactions: Reaction[]): void {
  client.setQueryData<InfinitePages>(['messages', channelId], (data) => withReactions(data, messageId, reactions))
}

function isReactionChange(value: unknown): value is { message_id: string; channel_id: string; reactions: Reaction[] } {
  const v = value as { message_id?: unknown; channel_id?: unknown; reactions?: unknown } | null
  return typeof v === 'object' && v !== null && typeof v.message_id === 'string' && typeof v.channel_id === 'string' && Array.isArray(v.reactions)
}

/** A message from the server (sent, received live, edited, deleted) into its conversation. */
export function applyMessage(client: QueryClient, message: Message): void {
  client.setQueryData<InfinitePages>(['messages', message.channel_id], (data) => withMessage(data, message))
}

function isMessage(value: unknown): value is Message {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string' && typeof (value as { channel_id?: unknown }).channel_id === 'string'
}

/**
 * Listens for new and changed messages on the channel topics the shell joins (the same at most
 * 90 as the sidebar's, C2). Only the difference is joined or left. Returns nothing: it cleans up
 * on unmount.
 */
export function useMessageTopics(client: QueryClient, channelIds: string[], enabled: boolean, myId: string | null = null) {
  const joined = useRef(new Map<string, () => void>())
  // Who I am, read by the listeners when a message arrives (my own never count as unread, O1).
  const me = useRef(myId)
  useEffect(() => {
    me.current = myId
  }, [myId])
  const key = enabled ? channelIds.slice().sort().join(',') : ''

  useEffect(() => {
    const wanted = new Set(key ? key.split(',') : [])
    for (const [id, stop] of joined.current) {
      if (!wanted.has(id)) {
        stop()
        joined.current.delete(id)
      }
    }
    for (const id of wanted) {
      if (joined.current.has(id)) continue
      const stopCreated = listen(`channel:${id}`, 'message_created', (payload) => {
        if (!isMessage(payload)) return
        applyMessage(client, payload)
        // A task notice (O7) is quiet: never unread, never the sidebar's preview.
        if (!isNotice(payload)) noteMessage(client, payload, me.current)
      })
      const stopUpdated = listen(`channel:${id}`, 'message_updated', (payload) => {
        if (!isMessage(payload)) return
        applyMessage(client, payload)
        // An edited or deleted last message must not stay as the sidebar's preview (M4).
        refreshMyChannels(client)
      })
      // The message's whole list (M9): applied twice it changes nothing.
      const stopReactions = listen(`channel:${id}`, 'reaction_changed', (payload) => {
        if (isReactionChange(payload)) applyReactions(client, payload.channel_id, payload.message_id, payload.reactions)
      })
      joined.current.set(id, () => {
        stopCreated()
        stopUpdated()
        stopReactions()
      })
    }
  }, [key, client])

  useEffect(() => {
    const current = joined.current
    return () => {
      for (const stop of current.values()) stop()
      current.clear()
    }
  }, [])
}

/** After a reconnect: the open conversation asks again; the others are asked when opened. */
export function startMessagesResync(client: QueryClient): () => void {
  return onResync(() => {
    void client.invalidateQueries({ queryKey: ['messages'], predicate: (query) => query.queryKey[1] !== 'outbox' }, { cancelRefetch: false })
  })
}

// --- File addresses (M6): signed per page in one request, in memory only ---

/** What a message shows at once: its pictures' small copies and its videos' posters. Files are signed on a press. */
export function pathsToSign(messages: Message[]): string[] {
  return messages.flatMap((message) =>
    message.deleted_at
      ? []
      : (message.attachments ?? []).flatMap((file) =>
          // A video shows its poster (037); the video itself is signed when play is pressed.
          file.kind === 'image' ? [file.thumb_path ?? file.storage_path] : file.kind === 'video' && file.thumb_path ? [file.thumb_path] : [],
        ),
  )
}

const NO_URLS: Record<string, string> = {}

/**
 * Addresses for the pictures the conversation shows, in one request (budget 8), kept 50 of their
 * 60 minutes. A new picture signs the batch again, the old addresses staying on screen meanwhile.
 * The persister never writes `['files', …]`: they expire.
 */
export function useFileUrls(messages: Message[]): Record<string, string> {
  const paths = [...new Set(pathsToSign(messages))].sort()
  const { data } = useQuery({
    queryKey: ['files', ...paths],
    queryFn: () => signFiles(paths),
    enabled: paths.length > 0,
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
    placeholderData: keepPreviousData,
  })
  return data ?? NO_URLS
}
