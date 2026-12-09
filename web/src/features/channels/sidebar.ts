import type { MyChannel } from './api.ts'

// How the sidebar orders, filters and listens. Plain functions, tested on their own.

/** Realtime allows 100 topics per connection; the app keeps room for directory, user and more. */
export const CHANNEL_TOPIC_LIMIT = 90

/** Lowercase, without accents: "Producción" and "produccion" match. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** When a channel last saw activity: its last message, or when I joined. */
export function activity(channel: Pick<MyChannel, 'last_message_at' | 'joined_at'>): number {
  return Date.parse(channel.last_message_at ?? channel.joined_at)
}

export function byActivity<T extends Pick<MyChannel, 'last_message_at' | 'joined_at' | 'id'>>(list: T[]): T[] {
  return list.slice().sort((a, b) => activity(b) - activity(a) || a.id.localeCompare(b.id))
}

export type SidebarRow = {
  id: string
  /** The channel's name, or the other person's name for a direct message. */
  name: string
  kind: MyChannel['kind']
  /** A direct message's other person, for their picture. */
  personId: string | null
  unread: number
  mentions: number
  muted: boolean
}

/**
 * Listed in the sidebar: not archived (its address still opens it); a direct message only once it
 * has a message, or while it is the open one. So the other person sees it arrive with the first
 * message, and one started and left empty goes away (M3).
 */
export function listed(channel: MyChannel, currentChannelId: string | null): boolean {
  if (channel.archived_at) return false
  return channel.kind !== 'dm' || channel.last_message_at !== null || channel.id === currentChannelId
}

/**
 * The sidebar's two lists: channels, then direct messages, each by last activity. `nameOf` gives
 * a person's name; `currentChannelId` is the open conversation.
 */
export function sidebarRows(channels: MyChannel[], nameOf: (personId: string) => string, currentChannelId: string | null = null) {
  const rows = byActivity(channels.filter((channel) => listed(channel, currentChannelId))).map(
    (channel): SidebarRow => ({
      id: channel.id,
      name: channel.kind === 'dm' ? (channel.dm_user_id ? nameOf(channel.dm_user_id) : '') : (channel.name ?? ''),
      kind: channel.kind,
      personId: channel.dm_user_id,
      unread: channel.unread_count,
      mentions: channel.mention_count,
      muted: channel.notify === 'none',
    }),
  )
  return { channels: rows.filter((row) => row.kind !== 'dm'), directMessages: rows.filter((row) => row.kind === 'dm') }
}

/** The rows whose name contains what was typed, ignoring accents and capitals. */
export function filterRows(rows: SidebarRow[], query: string): SidebarRow[] {
  const wanted = fold(query.trim())
  return wanted ? rows.filter((row) => fold(row.name).includes(wanted)) : rows
}

/** The channel topics to join live: the most recently active ones, at most the limit. */
export function topicsToJoin(channels: MyChannel[], limit = CHANNEL_TOPIC_LIMIT): string[] {
  return byActivity(channels.filter((channel) => !channel.archived_at))
    .slice(0, limit)
    .map((channel) => channel.id)
}

/** Browse rows whose name or topic contains what was typed, ignoring accents and capitals. */
export function filterBrowse<T extends { name: string; topic: string | null }>(rows: T[], query: string): T[] {
  const wanted = fold(query.trim())
  return wanted ? rows.filter((row) => fold(`${row.name} ${row.topic ?? ''}`).includes(wanted)) : rows
}
