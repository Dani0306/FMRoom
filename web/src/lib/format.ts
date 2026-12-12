import type { Database } from '@/lib/database.types.ts'
import type { Key, Locale } from '@/lib/i18n/index.ts'

const pluralRules = new Map<Locale, Intl.PluralRules>()

/** 'one' or 'other' for a count in this language, from the browser's own rules. */
export function pluralForm(locale: Locale, count: number): 'one' | 'other' {
  let rules = pluralRules.get(locale)
  if (!rules) {
    rules = new Intl.PluralRules(locale)
    pluralRules.set(locale, rules)
  }
  return rules.select(count) === 'one' ? 'one' : 'other'
}

// Labels for fixed values: the one place they are chosen. Each returns a dictionary key.

export function companyRoleLabel(role: 'admin' | 'member'): Key {
  return role === 'admin' ? 'role.admin' : 'role.member'
}

export function profileStatusLabel(status: 'invited' | 'active' | 'removed'): Key {
  return status === 'invited' ? 'status.invited' : status === 'removed' ? 'status.removed' : 'status.active'
}

export function channelKindLabel(kind: 'public' | 'private'): Key {
  return kind === 'public' ? 'channel.kind.public' : 'channel.kind.private'
}

export function notifyLabel(level: 'all' | 'mentions' | 'none'): Key {
  return level === 'all' ? 'notify.all' : level === 'mentions' ? 'notify.mentions' : 'notify.none'
}

export function taskStatusLabel(status: 'todo' | 'doing' | 'done'): Key {
  return status === 'todo' ? 'task.status.todo' : status === 'doing' ? 'task.status.doing' : 'task.status.done'
}

// --- Due dates (O6): a date with no time, never a moment ---

/** Today's date where the person is (the device's own clock and zone), as YYYY-MM-DD. */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The day after a YYYY-MM-DD date, worked out on its parts (no zone involved). */
function nextDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const next = new Date(Date.UTC(year, month - 1, day + 1))
  return next.toISOString().slice(0, 10)
}

/** Overdue: due before today, and not done. YYYY-MM-DD strings compare as dates. */
export function isOverdue(due: string | null, status: 'todo' | 'doing' | 'done', now: Date): boolean {
  return due !== null && status !== 'done' && due < localDate(now)
}

/**
 * How a due date reads: "Hoy", "Mañana", or the date (with its year when not this year). Built
 * from the date's own parts: `new Date('2026-12-09')` would be midnight UTC, which in Medellín is
 * still the 8th.
 */
export function dueLabel(due: string, now: Date, locale: Locale): { relative: 'today' | 'tomorrow' } | { text: string } {
  const today = localDate(now)
  if (due === today) return { relative: 'today' }
  if (due === nextDay(today)) return { relative: 'tomorrow' }
  const [year, month, day] = due.split('-').map(Number) as [number, number, number]
  const sameYear = year === now.getFullYear()
  const text = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
  return { text }
}

/**
 * A due date as a plain date, never "Hoy" (O7: a notice is a record, and "today" goes stale): the
 * day and month, with the year when it is not this year. From the date's own parts, as dueLabel().
 */
export function formatDueDate(due: string, now: Date, locale: Locale): string {
  const [year, month, day] = due.split('-').map(Number) as [number, number, number]
  const sameYear = year === now.getFullYear()
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
}

// --- Reactions (M9) ---

export type ReactionEmoji = Database['public']['Enums']['reaction_emoji']

/** The eight, in the fixed set's order (the database's enum order), with the character drawn. */
export const REACTION_GLYPHS: Record<ReactionEmoji, string> = {
  thumbs_up: '👍',
  heart: '❤️',
  laugh: '😂',
  wow: '😮',
  sad: '😢',
  pray: '🙏',
  fire: '🔥',
  check: '✅',
}

export const REACTION_ORDER = Object.keys(REACTION_GLYPHS) as ReactionEmoji[]

/** What a reaction is called, read aloud and in its chip's name. */
const REACTION_NAMES: Record<ReactionEmoji, Key> = {
  thumbs_up: 'reactions.thumbs_up',
  heart: 'reactions.heart',
  laugh: 'reactions.laugh',
  wow: 'reactions.wow',
  sad: 'reactions.sad',
  pray: 'reactions.pray',
  fire: 'reactions.fire',
  check: 'reactions.check',
}

export function reactionNameKey(emoji: ReactionEmoji): Key {
  return REACTION_NAMES[emoji]
}

// --- Membership notices (C6) ---

/** The sentence a membership notice reads as; a removal with no actor is a removal from FMRoom. */
export function memberNoticeKey(event: { action: 'joined' | 'added' | 'removed' | 'left'; actor_id: string | null }): Key {
  switch (event.action) {
    case 'joined':
      return 'memberNotice.joined'
    case 'added':
      return 'memberNotice.added'
    case 'removed':
      return event.actor_id ? 'memberNotice.removed' : 'memberNotice.gone'
    case 'left':
      return 'memberNotice.left'
  }
}

// --- Task notices (O7) ---

/** The sentence a task notice reads as: by what changed (and for a status, to what). */
export function taskNoticeKey(event: { action: 'created' | 'status' | 'owner' | 'due' | 'deleted'; status: 'todo' | 'doing' | 'done'; due_date: string | null; owner_id?: string | null }): Key {
  switch (event.action) {
    case 'created':
      return event.owner_id === null ? 'taskNotice.createdEveryone' : 'taskNotice.created'
    case 'status':
      return event.status === 'todo' ? 'taskNotice.status.todo' : event.status === 'doing' ? 'taskNotice.status.doing' : 'taskNotice.status.done'
    case 'owner':
      return event.owner_id === null ? 'taskNotice.ownerEveryone' : 'taskNotice.owner'
    case 'due':
      return event.due_date ? 'taskNotice.due' : 'taskNotice.dueRemoved'
    case 'deleted':
      return 'taskNotice.deleted'
  }
}

// --- Times and days (M2) ---

const timeFormats = new Map<Locale, Intl.DateTimeFormat>()
const dayFormats = new Map<string, Intl.DateTimeFormat>()

/** A message's time of day, in the person's language (14:05, or 2:05 PM). */
export function formatTime(iso: string, locale: Locale): string {
  let format = timeFormats.get(locale)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })
    timeFormats.set(locale, format)
  }
  return format.format(new Date(iso))
}

/** The local calendar day of a moment, as YYYY-MM-DD (the device's time zone). */
export function dayKey(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/**
 * A day separator: 'today' or 'yesterday' for the caller to translate, or the date written out
 * in the person's language (with the year only when it is not this year).
 */
export function dayLabel(iso: string, now: Date, locale: Locale): { relative: 'today' | 'yesterday' } | { text: string } {
  const key = dayKey(iso)
  if (key === dayKey(now)) return { relative: 'today' }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (key === dayKey(yesterday)) return { relative: 'yesterday' }
  const date = new Date(iso)
  const withYear = date.getFullYear() !== now.getFullYear()
  const cacheKey = `${locale}:${withYear}`
  let format = dayFormats.get(cacheKey)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) })
    dayFormats.set(cacheKey, format)
  }
  return { text: format.format(date) }
}

/** A file's size in the person's language: "840 kB", "12,4 MB" (M6). */
export function formatSize(bytes: number, locale: Locale): string {
  const units = [
    { unit: 'megabyte', size: 1000 * 1000 },
    { unit: 'kilobyte', size: 1000 },
  ] as const
  for (const { unit, size } of units) {
    if (bytes >= size) {
      const value = bytes / size
      return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: value < 10 ? 1 : 0 }).format(value)
    }
  }
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte', unitDisplay: 'short' }).format(bytes)
}

/** A file's type as a person reads it: "PDF", "ZIP"; the extension when the type says little (M6). */
export function fileTypeLabel(mimeType: string, fileName: string): string {
  const extension = /\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1]
  if (mimeType === 'application/pdf') return 'PDF'
  return (extension ?? mimeType.split('/')[1] ?? '').toUpperCase()
}

/** A length as minutes and seconds: "0:03", "4:59" (M7). */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
