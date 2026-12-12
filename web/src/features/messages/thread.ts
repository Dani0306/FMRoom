import type { Cursor, Message, Quote, Reaction } from './api.ts'

// Plain functions over the cached pages and the outbox. Tested on their own.

export type InfinitePages = { pages: Message[][]; pageParams: unknown[] }

/** The send state, in the browser only: absent once the server has the message. */
export type SendState = 'sending' | 'failed'

/** A message of mine not yet confirmed by the server, kept in the persisted outbox. */
export type OutboxEntry = Message & { state: SendState }

/** The microseconds past the millisecond in a database time ("…:05.123456+00:00" → 456); 0 when it has none. */
function microsOf(iso: string): number {
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? ''
  return Number(fraction.padEnd(6, '0').slice(3, 6))
}

/**
 * Newest first, as the pages hold them: by created_at, then id, as the database orders them. Times
 * are compared to the microsecond, which Date.parse drops: two task notices of one edit (O7) are
 * written microseconds apart and would otherwise be ordered by their random ids.
 */
export function newerFirst(a: Pick<Message, 'created_at' | 'id'>, b: Pick<Message, 'created_at' | 'id'>): number {
  const byTime = Date.parse(b.created_at) - Date.parse(a.created_at) || microsOf(b.created_at) - microsOf(a.created_at)
  return byTime !== 0 ? byTime : b.id.localeCompare(a.id)
}

/**
 * Writes a message into the cached pages by id: an edit or a delete replaces it wherever it is; a
 * new one goes into the newest page in order. The sender's own echo changes nothing (AGENTS §11).
 */
export function withMessage(data: InfinitePages | undefined, message: Message): InfinitePages | undefined {
  if (!data) return data
  let found = false
  const quote = quoteOf(message)
  const pages = data.pages.map((page) =>
    page.map((item) => {
      if (item.id === message.id) {
        found = true
        return message
      }
      // A reply to it shows its quote as it is now: edited, or "Mensaje original eliminado" (M5).
      if (item.reply_to?.id === message.id) return { ...item, reply_to: quote }
      return item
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

/** The quote a reply carries of a message, as the database builds it (M5). */
export function quoteOf(message: Message): Quote {
  const deleted = message.deleted_at !== null
  return { id: message.id, author_id: message.author_id, body: deleted ? '' : message.body.slice(0, 140), created_at: message.created_at, deleted }
}

/** Whether a message is among the cached pages. */
export function hasMessage(data: InfinitePages | undefined, id: string): boolean {
  return data?.pages.some((page) => page.some((message) => message.id === id)) ?? false
}

/**
 * Older messages fetched in one go (newest first, whole pages of 50) appended as pages after the
 * ones loaded, each with the cursor that would have fetched it, so "load older" and a refetch go on
 * from there as if they had been fetched one page at a time.
 */
export function withOlderPages(data: InfinitePages, rows: Message[], pageSize: number): InfinitePages {
  const pages = [...data.pages]
  const pageParams = [...data.pageParams]
  for (let start = 0; start < rows.length; start += pageSize) {
    const previous = pages.at(-1)?.at(-1)
    pageParams.push(previous ? ({ created_at: previous.created_at, id: previous.id } satisfies Cursor) : null)
    pages.push(rows.slice(start, start + pageSize))
  }
  return { pages, pageParams }
}

/**
 * One message's reactions replaced wherever it is (M9: a toggle, or reaction_changed with the whole
 * list). A message not loaded is left alone: its page will bring them.
 */
export function withReactions(data: InfinitePages | undefined, messageId: string, reactions: Reaction[]): InfinitePages | undefined {
  if (!data) return data
  let found = false
  const pages = data.pages.map((page) =>
    page.map((message) => {
      if (message.id !== messageId) return message
      found = true
      return { ...message, reactions }
    }),
  )
  return found ? { ...data, pages } : data
}
