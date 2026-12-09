import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { sendMessage } from './api.ts'
import { applyMessage, readOutbox, writeOutbox, type OutboxEntry } from './queries.ts'

// Sending. Not a useMutation: several messages can be on their way at once, and what matters
// (sending, failed) lives in the persisted outbox, so it is drawn by the list and survives a reload.

/** Sends an outbox entry; the same id is stored once (M1), so this is safe to repeat. */
export async function deliver(client: QueryClient, entry: OutboxEntry): Promise<void> {
  // Known to be offline: "No enviado" at once, without a request the browser would only fail.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    writeOutbox(client, (outbox) => outbox.map((item) => (item.id === entry.id ? { ...item, state: 'failed' } : item)))
    return
  }
  writeOutbox(client, (outbox) => outbox.map((item) => (item.id === entry.id ? { ...item, state: 'sending' } : item)))
  try {
    const stored = await sendMessage({ id: entry.id, channelId: entry.channel_id, body: entry.body, replyToId: entry.reply_to_id })
    // The stored message into the conversation first, then out of the outbox: never a gap.
    applyMessage(client, stored)
    writeOutbox(client, (outbox) => outbox.filter((item) => item.id !== entry.id))
  } catch {
    writeOutbox(client, (outbox) => outbox.map((item) => (item.id === entry.id ? { ...item, state: 'failed' } : item)))
  }
}

/** Every message that did not go out, again (the connection came back). */
export function resendFailed(client: QueryClient): void {
  for (const entry of readOutbox(client)) {
    if (entry.state === 'failed') void deliver(client, entry)
  }
}

/** Send, Retry and Discard for the conversation. */
export function useSending(myId: string | null) {
  const client = useQueryClient()
  const send = useCallback(
    (channelId: string, body: string, replyToId: string | null = null) => {
      if (!myId) return
      const entry: OutboxEntry = {
        id: crypto.randomUUID(),
        channel_id: channelId,
        author_id: myId,
        body,
        reply_to_id: replyToId,
        // Only for its place in the list until the server answers with its own time.
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        attachments: [],
        mentions: [],
        state: 'sending',
      }
      // On screen in this frame (budget 6), then out.
      writeOutbox(client, (outbox) => [...outbox, entry])
      void deliver(client, entry)
    },
    [client, myId],
  )
  const retry = useCallback(
    (id: string) => {
      const entry = readOutbox(client).find((item) => item.id === id)
      if (entry) void deliver(client, entry)
    },
    [client],
  )
  const discard = useCallback((id: string) => writeOutbox(client, (outbox) => outbox.filter((item) => item.id !== id)), [client])
  return { send, retry, discard }
}
