import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only messages file that talks to Supabase.

type MessageRow = Database['public']['Tables']['messages']['Row']

/** A message as the app holds it (private.message_json): the row, its files (M6), its mentions (O2). */
export type Message = Pick<
  MessageRow,
  'id' | 'channel_id' | 'author_id' | 'body' | 'reply_to_id' | 'created_at' | 'edited_at' | 'deleted_at'
> & { attachments: unknown[]; mentions: string[] }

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

export class SendFailed extends Error {
  readonly kind: 'network' | 'refused' | 'unknown'
  constructor(kind: 'network' | 'refused' | 'unknown') {
    super(`Send failed: ${kind}`)
    this.kind = kind
  }
}

/** Sends a message with an id made here; the same id twice is stored once (M1). */
export async function sendMessage(input: { id: string; channelId: string; body: string; replyToId: string | null }): Promise<Message> {
  const { data, error } = await supabase.rpc('send_message', {
    p_id: input.id,
    p_channel_id: input.channelId,
    p_body: input.body,
    ...(input.replyToId ? { p_reply_to_id: input.replyToId } : {}),
  })
  if (!error) return data as unknown as Message
  if (error.message.includes('Failed to fetch')) throw new SendFailed('network')
  if (error.code === '42501' || error.code === '22023' || error.code === '23505') throw new SendFailed('refused')
  throw new SendFailed('unknown')
}
