import { dayKey } from '@/lib/format.ts'
import type { Message } from './api.ts'
import type { SendState } from './thread.ts'

/** Messages from one person within this time read as one run: their name and picture once. */
export const RUN_GAP_MS = 5 * 60 * 1000

export type ListItem =
  | { kind: 'day'; key: string; at: string }
  | { kind: 'message'; key: string; message: Message & { state?: SendState }; startsRun: boolean }

/**
 * Oldest first in, the list's rows out: a day separator before each new day, and runs by author.
 * `runStarts` are messages that start a run whatever comes before them: the oldest of each loaded
 * page, so loading the page before it never takes a header off a row already on screen (budget 7).
 */
export function toListItems(messages: (Message & { state?: SendState })[], runStarts: ReadonlySet<string> = new Set()): ListItem[] {
  const items: ListItem[] = []
  let previous: Message | undefined
  for (const message of messages) {
    const day = dayKey(message.created_at)
    const newDay = !previous || dayKey(previous.created_at) !== day
    if (newDay) items.push({ kind: 'day', key: `day-${day}`, at: message.created_at })
    const startsRun =
      newDay ||
      runStarts.has(message.id) ||
      !previous ||
      previous.author_id !== message.author_id ||
      Date.parse(message.created_at) - Date.parse(previous.created_at) > RUN_GAP_MS
    items.push({ kind: 'message', key: message.id, message, startsRun })
    previous = message
  }
  return items
}
