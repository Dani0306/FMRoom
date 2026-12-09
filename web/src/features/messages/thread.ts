import type { Message } from './api.ts'

// Plain functions over the cached pages and the outbox. Tested on their own.

export type InfinitePages = { pages: Message[][]; pageParams: unknown[] }

/** The send state, in the browser only: absent once the server has the message. */
export type SendState = 'sending' | 'failed'

/** A message of mine not yet confirmed by the server, kept in the persisted outbox. */
export type OutboxEntry = Message & { state: SendState }

/** Newest first, as the pages hold them: by created_at, then id. */
export function newerFirst(a: Pick<Message, 'created_at' | 'id'>, b: Pick<Message, 'created_at' | 'id'>): number {
  const byTime = Date.parse(b.created_at) - Date.parse(a.created_at)
  return byTime !== 0 ? byTime : b.id.localeCompare(a.id)
}

/**
 * Writes a message into the cached pages by id: an edit or a delete replaces it wherever it is; a
 * new one goes into the newest page in order. The sender's own echo changes nothing (AGENTS §11).
 */
export function withMessage(data: InfinitePages | undefined, message: Message): InfinitePages | undefined {
  if (!data) return data
  let found = false
  const pages = data.pages.map((page) =>
    page.map((item) => {
      if (item.id !== message.id) return item
      found = true
      return message
    }),
  )
  if (found) return { ...data, pages }
  const [first = [], ...rest] = pages
  return { ...data, pages: [[message, ...first].sort(newerFirst), ...rest] }
}

/**
 * What the list shows, oldest first: the server's messages plus my outbox entries for this
 * channel that the server does not have yet. An entry the server already has is shown as stored.
 */
export function mergeForDisplay(
  data: InfinitePages | undefined,
  outbox: OutboxEntry[],
  channelId: string,
): (Message & { state?: SendState })[] {
  const stored = data ? data.pages.flat() : []
  const known = new Set(stored.map((message) => message.id))
  const pending = outbox.filter((entry) => entry.channel_id === channelId && !known.has(entry.id))
  return [...stored, ...pending].sort(newerFirst).reverse()
}

/** After a reload, a send that was on its way has no request any more: show it as not sent. */
export function restoredOutbox(outbox: OutboxEntry[]): OutboxEntry[] {
  return outbox.map((entry) => (entry.state === 'sending' ? { ...entry, state: 'failed' } : entry))
}
