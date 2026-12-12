import { REACTION_ORDER } from '@/lib/format.ts'
import type { Reaction } from './api.ts'

/** Whether I am among those who reacted with this emoji. */
export function hasReacted(reactions: Reaction[] | undefined, emoji: Reaction['emoji'], myId: string | null): boolean {
  return myId !== null && (reactions ?? []).some((reaction) => reaction.emoji === emoji && reaction.users.includes(myId))
}

/**
 * The list after I press an emoji (M9): mine taken back if it was there (its chip gone when nobody
 * is left), else added at the end of its people, the chips kept in the fixed set's order.
 */
export function toggledReactions(reactions: Reaction[] | undefined, emoji: Reaction['emoji'], myId: string): Reaction[] {
  const list = reactions ?? []
  if (hasReacted(list, emoji, myId)) {
    return list
      .map((reaction) => (reaction.emoji === emoji ? { ...reaction, users: reaction.users.filter((id) => id !== myId) } : reaction))
      .filter((reaction) => reaction.users.length > 0)
  }
  const existing = list.find((reaction) => reaction.emoji === emoji)
  const next = existing
    ? list.map((reaction) => (reaction.emoji === emoji ? { ...reaction, users: [...reaction.users, myId] } : reaction))
    : [...list, { emoji, users: [myId] }]
  return next.sort((a, b) => REACTION_ORDER.indexOf(a.emoji) - REACTION_ORDER.indexOf(b.emoji))
}
