import { dayKey } from '@/lib/format.ts'
import { isNotice, type Message, type TaskEvent } from './api.ts'
import type { SendState } from './thread.ts'

/** Messages from one person within this time read as one run: their name and picture once. */
export const RUN_GAP_MS = 5 * 60 * 1000

export type ListItem =
  | { kind: 'day'; key: string; at: string }
  /** "Nuevos": above the first message I had not read when I opened the conversation (O1). */
  | { kind: 'unread'; key: string }
  | { kind: 'message'; key: string; message: Message & { state?: SendState }; startsRun: boolean }
  /** A task notice (O7): its own line, never part of a run, never "Nuevos". */
  | { kind: 'notice'; key: string; message: Message & { task_event: TaskEvent } }

/**
 * Oldest first in, the list's rows out: a day separator before each new day, and runs by author.
 * `runStarts` are messages that start a run whatever comes before them: the oldest of each loaded
 * page, so loading the page before it never takes a header off a row already on screen (budget 7).
 */
export function toListItems(
  messages: (Message & { state?: SendState })[],
  runStarts: ReadonlySet<string> = new Set(),
  /**
   * Where "Nuevos" goes (O1): my read marker when I opened the conversation, its newest message then
   * (what arrives while I am here is read as it comes, not news), and who I am.
   */
  unread: { after: string; until: string; myId: string | null } | null = null,
): ListItem[] {
  const items: ListItem[] = []
  let previous: Message | undefined
  let marked = false
  for (const message of messages) {
    const day = dayKey(message.created_at)
    const newDay = !previous || dayKey(previous.created_at) !== day
    if (newDay) items.push({ kind: 'day', key: `day-${day}`, at: message.created_at })
    if (isNotice(message)) {
      items.push({ kind: 'notice', key: message.id, message })
      previous = message
      continue
    }
    // Never above my own: what I wrote is not news to me.
    const firstUnread =
      !marked &&
      unread !== null &&
      message.author_id !== unread.myId &&
      !message.state &&
      Date.parse(message.created_at) > Date.parse(unread.after) &&
      Date.parse(message.created_at) <= Date.parse(unread.until)
    if (firstUnread) {
      items.push({ kind: 'unread', key: 'unread' })
      marked = true
    }
    const startsRun =
      newDay ||
      firstUnread ||
      runStarts.has(message.id) ||
      !previous ||
      // After a notice the name comes again: the notice stood between them.
      isNotice(previous) ||
      previous.author_id !== message.author_id ||
      Date.parse(message.created_at) - Date.parse(previous.created_at) > RUN_GAP_MS
    items.push({ kind: 'message', key: message.id, message, startsRun })
    previous = message
  }
  return items
}
