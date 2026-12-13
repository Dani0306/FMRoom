import { fold } from '@/features/channels/sidebar.ts'

// @mentions in the browser (O2): finding the `@` being typed, choosing someone, and splitting a
// body into text and mentions for drawing. Who a message really mentions is the database's word
// (`message.mentions`): text that looks like a mention but is not one stays text.

const NAME = /[a-z0-9._]/i
/** What may stand right before an `@` that starts a mention (so an email address never does). */
const BEFORE = /[^a-z0-9._@]/i

export type MentionQuery = { start: number; query: string }

/** The `@…` being typed just before the caret, or null. */
export function mentionAt(text: string, caret: number): MentionQuery | null {
  let start = caret
  while (start > 0 && NAME.test(text[start - 1]!) && caret - start < 20) start -= 1
  if (start === 0 || text[start - 1] !== '@') return null
  const at = start - 1
  if (at > 0 && !BEFORE.test(text[at - 1]!)) return null
  return { start: at, query: text.slice(start, caret) }
}

/** The text with `@username ` in place of the `@…` that was typed, and where the caret goes. */
export function insertMention(text: string, typed: MentionQuery, caret: number, username: string) {
  const inserted = `@${username} `
  const next = text.slice(0, typed.start) + inserted + text.slice(caret).replace(/^ /, '')
  return { text: next, caret: typed.start + inserted.length }
}

/** The id of an option of the mention list, which the field points at. */
export const optionId = (list: string, index: number) => `${list}-option-${index}`

export type Mentionable = { id: string; name: string; username: string; avatarUrl: string | null }

/** The words that mention everyone in the conversation (O9); never a username. */
export const EVERYONE_WORDS = ['todos', 'all'] as const
export const EVERYONE_ID = 'everyone'

export function isEveryoneWord(username: string): boolean {
  return (EVERYONE_WORDS as readonly string[]).includes(username)
}

/**
 * Up to 8 people whose username, or a word of whose name, starts with what was typed. With
 * `everyoneName`, a first row mentions everyone (O9) when what was typed starts "todos" or "all";
 * it inserts the word that was being typed.
 */
export function matchMentionables(people: Mentionable[], query: string, limit = 8, everyoneName?: string): Mentionable[] {
  const wanted = fold(query)
  const everyone: Mentionable[] =
    everyoneName && wanted && EVERYONE_WORDS.some((word) => word.startsWith(wanted))
      ? [{ id: EVERYONE_ID, name: everyoneName, username: 'todos'.startsWith(wanted) ? 'todos' : 'all', avatarUrl: null }]
      : []
  if (!wanted) return people.slice(0, limit)
  return [
    ...everyone,
    ...people.filter((person) => fold(person.username).startsWith(wanted) || fold(person.name).split(/\s+/).some((word) => word.startsWith(wanted))),
  ].slice(0, limit)
}

export type BodyPart = { kind: 'text'; text: string } | { kind: 'mention'; username: string; self: boolean }

const MENTION = /(^|[^a-z0-9._@])@([a-z0-9._]{3,30})/gi

/**
 * Text split into plain parts and mentions. `kindOf(username)` says who it is to the reader
 * ('self', 'other') when the message mentions that person, or null: then it stays text. A
 * trailing `.` is punctuation when the name without it is the one mentioned.
 */
export function splitMentions(text: string, kindOf: (username: string) => 'self' | 'other' | null): BodyPart[] {
  const parts: BodyPart[] = []
  let last = 0
  for (const match of text.matchAll(MENTION)) {
    const lead = match[1]!
    let username = match[2]!.toLowerCase()
    let kind = kindOf(username)
    if (!kind && username.endsWith('.')) {
      username = username.replace(/\.+$/, '')
      kind = kindOf(username)
    }
    if (!kind) continue
    const at = match.index + lead.length
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) })
    parts.push({ kind: 'mention', username, self: kind === 'self' })
    last = at + 1 + username.length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts.length ? parts : [{ kind: 'text', text }]
}
