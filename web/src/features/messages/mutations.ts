import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { ChangeFailed, deleteMessage, editMessage, react, sendMessage, unreact, type Attachment, type ChangedRow, type Message, type Quote, type Reaction } from './api.ts'
import { applyMessage, applyReactions, readOutbox, writeOutbox, type OutboxEntry } from './queries.ts'
import { hasReacted, toggledReactions } from './reactions.ts'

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
    const stored = await sendMessage({
      id: entry.id,
      channelId: entry.channel_id,
      body: entry.body,
      replyToId: entry.reply_to_id,
      attachments: entry.attachments,
    })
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
    (channelId: string, body: string, replyTo: Quote | null = null, files: { messageId: string; attachments: Attachment[] } | null = null) => {
      if (!myId) return
      const entry: OutboxEntry = {
        // With files, the id their folder was named after (M6); else a new one.
        id: files?.messageId ?? crypto.randomUUID(),
        channel_id: channelId,
        author_id: myId,
        body,
        reply_to_id: replyTo?.id ?? null,
        // The quote on screen at once; the stored message brings the database's own (M5).
        reply_to: replyTo,
        // Only for its place in the list until the server answers with its own time.
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        // Their rows (paths and sizes, never an address), so a retry sends them again.
        attachments: files?.attachments ?? [],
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

/** The stored row, with the files and mentions the cached message already had. */
function stored(row: ChangedRow, before: Message): Message {
  return { ...before, ...row }
}

/**
 * Edit and delete, optimistic: on screen at once, then the stored message; on a failure the
 * message goes back as it was and the caller is told why. Not in the outbox: an edit corrects
 * something already stored, so a stale one must never be replayed after a reload (M4).
 */
export function useChanges() {
  const client = useQueryClient()
  const run = useCallback(
    async (before: Message, optimistic: Message, write: () => Promise<ChangedRow>): Promise<ChangeFailed['kind'] | null> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network'
      applyMessage(client, optimistic)
      try {
        applyMessage(client, stored(await write(), before))
        return null
      } catch (error) {
        applyMessage(client, before)
        return error instanceof ChangeFailed ? error.kind : 'unknown'
      }
    },
    [client],
  )
  const edit = useCallback(
    (message: Message, body: string) =>
      run(message, { ...message, body, edited_at: new Date().toISOString() }, () => editMessage(message.id, body)),
    [run],
  )
  const remove = useCallback(
    (message: Message) =>
      run(message, { ...message, body: '', deleted_at: new Date().toISOString() }, () => deleteMessage(message.id)),
    [run],
  )
  return { edit, remove }
}

/**
 * Reacting (M9), optimistic: the chip changes at once, then the database; on a refusal the list
 * goes back as it was and the caller is told why. Not in the outbox: a stale toggle replayed after
 * a reload could undo a newer one, as with edits.
 */
export function useReact(myId: string | null) {
  const client = useQueryClient()
  return useCallback(
    async (message: Message, emoji: Reaction['emoji']): Promise<ChangeFailed['kind'] | null> => {
      if (!myId) return 'refused'
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network'
      const before = message.reactions ?? []
      const mine = hasReacted(before, emoji, myId)
      applyReactions(client, message.channel_id, message.id, toggledReactions(before, emoji, myId))
      try {
        await (mine ? unreact(message.id, emoji, myId) : react(message.id, emoji))
        return null
      } catch (error) {
        applyReactions(client, message.channel_id, message.id, before)
        return error instanceof ChangeFailed ? error.kind : 'unknown'
      }
    },
    [client, myId],
  )
}
