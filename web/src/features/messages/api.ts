import type { Database, Json } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only messages file that talks to Supabase.

type MessageRow = Database['public']['Tables']['messages']['Row']

/** A file of a message (M6), as message_json() gives it: what the list needs to draw it. */
export type Attachment = {
  id: string
  kind: Database['public']['Enums']['attachment_kind']
  storage_path: string
  thumb_path: string | null
  file_name: string
  mime_type: string
  size_bytes: number
  width: number | null
  height: number | null
  duration_ms: number | null
  waveform: number[] | null
}

/** The short quote a reply carries of what it answers (M5): built by the database. */
export type Quote = { id: string; author_id: string | null; body: string; created_at: string; deleted: boolean }

/**
 * A task notice's snapshot (O7): what changed, by the database when a person changed a task. The
 * title, status, owner and date are the task's at that moment; a deleted task's notice still has them.
 */
export type TaskEvent = {
  task_id: string
  action: 'created' | 'status' | 'owner' | 'due' | 'deleted'
  title: string
  status: Database['public']['Enums']['task_status']
  /** Null: everyone in the conversation (O8). */
  owner_id: string | null
  due_date: string | null
}

/**
 * A message as the app holds it (private.message_json): the row, the quote of what it answers
 * (M5; absent in a copy cached before M5, read as none), its files (M6), its mentions (O2), and its
 * kind with a task notice's snapshot (O7; absent on a message still being sent, read as `text`).
 */
export type Message = Pick<
  MessageRow,
  'id' | 'channel_id' | 'author_id' | 'body' | 'reply_to_id' | 'created_at' | 'edited_at' | 'deleted_at'
> & {
  reply_to?: Quote | null
  attachments: Attachment[]
  mentions: string[]
  kind?: Database['public']['Enums']['message_kind']
  task_event?: TaskEvent | null
  /** A membership notice's snapshot (C6). */
  member_event?: MemberEvent | null
  /** Its reactions (M9), in the fixed set's order; absent on a message still being sent. */
  reactions?: Reaction[]
}

/** One emoji's reactions on a message (M9), as message_json() gives them: who, oldest first. */
export type Reaction = { emoji: Database['public']['Enums']['reaction_emoji']; users: string[] }

/** A membership notice's snapshot (C6): who joined, was added, was removed or left, and who did it. */
export type MemberEvent = {
  action: 'joined' | 'added' | 'removed' | 'left'
  user_id: string
  /** Who added or removed them; null when they acted themselves, or for removal from FMRoom. */
  actor_id: string | null
}

/** A notice (O7's tasks, C6's membership): the database's line, not something a person wrote. */
export function isNotice(message: Pick<Message, 'kind'>): boolean {
  return message.kind === 'task' || message.kind === 'member'
}

export function isTaskNotice(message: Pick<Message, 'kind' | 'task_event'>): message is Message & { kind: 'task'; task_event: TaskEvent } {
  return message.kind === 'task' && message.task_event != null
}

export function isMemberNotice(message: Pick<Message, 'kind' | 'member_event'>): message is Message & { kind: 'member'; member_event: MemberEvent } {
  return message.kind === 'member' && message.member_event != null
}

/** Where a page ends: the next one starts just before this message. */
export type Cursor = { created_at: string; id: string }

export const PAGE_SIZE = 50

/** One page of a conversation: up to 50 messages before the cursor, newest first. One request. */
export async function getPage(channelId: string, before: Cursor | null): Promise<Message[]> {
  const { data, error } = await supabase.rpc('channel_messages', {
    p_channel_id: channelId,
    ...(before ? { p_before_created_at: before.created_at, p_before_id: before.id } : {}),
  })
  if (error) throw error
  return data as unknown as Message[]
}

/**
 * Everything older than the cursor down to and including a quoted original, in whole pages of 50,
 * at most 1,000, newest first: one request however far back it is (M5). Empty when it cannot be read.
 */
export async function getThrough(channelId: string, before: Cursor, throughId: string): Promise<Message[]> {
  const { data, error } = await supabase.rpc('channel_messages_through', {
    p_channel_id: channelId,
    p_before_created_at: before.created_at,
    p_before_id: before.id,
    p_through_id: throughId,
  })
  if (error) throw error
  return data as unknown as Message[]
}

export class SendFailed extends Error {
  readonly kind: 'network' | 'refused' | 'unknown'
  constructor(kind: 'network' | 'refused' | 'unknown') {
    super(`Send failed: ${kind}`)
    this.kind = kind
  }
}

/** Sends a message with an id made here; the same id twice is stored once (M1). */
export async function sendMessage(input: {
  id: string
  channelId: string
  body: string
  replyToId: string | null
  attachments?: Attachment[]
}): Promise<Message> {
  const { data, error } = await supabase.rpc('send_message', {
    p_id: input.id,
    p_channel_id: input.channelId,
    p_body: input.body,
    ...(input.replyToId ? { p_reply_to_id: input.replyToId } : {}),
    ...(input.attachments?.length ? { p_attachments: input.attachments as unknown as Json } : {}),
  })
  if (!error) return data as unknown as Message
  if (error.message.includes('Failed to fetch')) throw new SendFailed('network')
  if (error.code === '42501' || error.code === '22023' || error.code === '23505') throw new SendFailed('refused')
  throw new SendFailed('unknown')
}

/** The stored row after an edit or a delete; its files and mentions are kept from the cached message. */
export type ChangedRow = Pick<Message, 'id' | 'channel_id' | 'author_id' | 'body' | 'reply_to_id' | 'created_at' | 'edited_at' | 'deleted_at'>

const ROW = 'id, channel_id, author_id, body, reply_to_id, created_at, edited_at, deleted_at'

export class ChangeFailed extends Error {
  readonly kind: 'network' | 'refused' | 'unknown'
  constructor(kind: 'network' | 'refused' | 'unknown') {
    super(`Change failed: ${kind}`)
    this.kind = kind
  }
}

/**
 * A plain update through the policies (M1, M4): the author edits; the author or a channel admin
 * deletes; never in an archived channel. A refused row is simply not returned.
 */
async function change(id: string, values: { body: string } | { deleted_at: string }): Promise<ChangedRow> {
  const { data, error } = await supabase.from('messages').update(values).eq('id', id).select(ROW).maybeSingle()
  if (data) return data
  if (!error) throw new ChangeFailed('refused')
  if (error.message.includes('Failed to fetch')) throw new ChangeFailed('network')
  if (error.code === '42501' || error.code === '22023') throw new ChangeFailed('refused')
  throw new ChangeFailed('unknown')
}

/** Edits my message; the database stamps `edited_at`. */
export function editMessage(id: string, body: string): Promise<ChangedRow> {
  return change(id, { body })
}

/** Deletes a message: the database stamps the time with its own clock and empties the body. */
export function deleteMessage(id: string): Promise<ChangedRow> {
  return change(id, { deleted_at: new Date().toISOString() })
}

/**
 * Adds my reaction (M9). The database sets who and where; the same one twice is already there,
 * which is what was wanted, so a repeat is not a failure.
 */
export async function react(messageId: string, emoji: Reaction['emoji']): Promise<void> {
  // The generated row asks for channel_id and user_id, which the database's trigger sets (and the
  // browser may not send: insert is granted on message_id and emoji only).
  const row = { message_id: messageId, emoji } as Database['public']['Tables']['reactions']['Insert']
  const { error } = await supabase.from('reactions').insert(row)
  if (!error || error.code === '23505') return
  if (error.message.includes('Failed to fetch')) throw new ChangeFailed('network')
  throw new ChangeFailed(error.code === '42501' || error.code === '23514' ? 'refused' : 'unknown')
}

/** Takes back my reaction (M9); the policy lets nobody take back another's. */
export async function unreact(messageId: string, emoji: Reaction['emoji'], myId: string): Promise<void> {
  const { error } = await supabase.from('reactions').delete().eq('message_id', messageId).eq('emoji', emoji).eq('user_id', myId)
  if (!error) return
  if (error.message.includes('Failed to fetch')) throw new ChangeFailed('network')
  throw new ChangeFailed(error.code === '42501' ? 'refused' : 'unknown')
}

/** How long a signed address lives; the app keeps it 50 minutes of that, in memory only. */
export const SIGNED_SECONDS = 60 * 60

/**
 * Addresses for files a page of messages shows, in one request (budget 8). The database decides
 * who may have one (M6): a non-member gets none. Never persisted: they expire.
 */
export async function signFiles(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {}
  const { data, error } = await supabase.storage.from('attachments').createSignedUrls(paths, SIGNED_SECONDS)
  if (error) throw error
  const urls: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) urls[item.path] = item.signedUrl
  return urls
}

/** One address, asked on a press: a picture's full copy, or a file to download under its name. */
export async function signFile(path: string, download?: string): Promise<string> {
  const { data, error } = await supabase.storage.from('attachments').createSignedUrl(path, 300, download ? { download } : undefined)
  if (error) throw error
  return data.signedUrl
}
