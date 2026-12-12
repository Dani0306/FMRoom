import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only channels file that talks to Supabase.

type Returned = Database['public']['Functions']['my_channels']['Returns'][number]

/** Columns of my_channels() that can be empty. Postgres keeps no "not null" for a function's
 *  columns, so the generator types them all as present; these are the ones the SQL can leave empty. */
type Nullable = 'name' | 'topic' | 'archived_at' | 'last_message_at' | 'dm_user_id' | 'last_message_preview' | 'last_message_author_id'

/** One row of my_channels(): a channel or direct message I am in, with what the sidebar shows. */
export type MyChannel = Omit<Returned, Nullable> & { [K in Nullable]: Returned[K] | null } & {
  /** Client-only (A9): a channel the first admin reads without being in it; nothing is written there. */
  viewOnly?: boolean
}

type OtherReturned = Database['public']['Functions']['other_channels']['Returns'][number]
/** A channel the first admin is not in (A9): read-only, under "Otros canales". */
export type OtherChannel = Omit<OtherReturned, 'topic' | 'archived_at' | 'last_message_at' | 'name'> & {
  name: string | null
  topic: string | null
  archived_at: string | null
  last_message_at: string | null
}

/** The first admin's other channels, in one request (A9); nothing for anyone else. */
export async function getOtherChannels(): Promise<OtherChannel[]> {
  const { data, error } = await supabase.rpc('other_channels')
  if (error) throw error
  return data
}

/** An other channel as the conversation page holds a channel (A9): read-only, nothing unread. */
export function asViewOnly(channel: OtherChannel): MyChannel {
  const at = channel.last_message_at ?? new Date(0).toISOString()
  return {
    ...channel,
    role: 'member',
    notify: 'none',
    last_read_at: at,
    joined_at: at,
    dm_user_id: null,
    last_message_preview: null,
    last_message_author_id: null,
    unread_count: 0,
    mention_count: 0,
    viewOnly: true,
  }
}

/** The whole sidebar in one request. */
export async function getMyChannels(): Promise<MyChannel[]> {
  const { data, error } = await supabase.rpc('my_channels')
  if (error) throw error
  return data
}

/** Whether a name is free for a public channel (private names may repeat, C3). */
export async function isChannelNameAvailable(name: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('channel_name_available', { p_name: name })
  if (error) throw error
  return data
}

type BrowseReturned = Database['public']['Functions']['browse_channels']['Returns'][number]

/** A public channel I can join: name, topic (can be empty) and member count. */
export type BrowseChannel = Omit<BrowseReturned, 'topic'> & { topic: string | null }

/** Browse in one request: the public, non-archived channels I am not in. */
export async function getBrowse(): Promise<BrowseChannel[]> {
  const { data, error } = await supabase.rpc('browse_channels')
  if (error) throw error
  return data
}

export type ChannelMember = Pick<Database['public']['Tables']['channel_members']['Row'], 'user_id' | 'role' | 'joined_at'> & {
  /** The channel's creator (A8): never made member nor removed by anyone else. */
  creator: boolean
}

/**
 * Who is in a channel, with their role and who created it: one request when the member panel opens
 * (the creator comes embedded through the channel's key).
 */
export async function getChannelMembers(channelId: string): Promise<ChannelMember[]> {
  const { data, error } = await supabase.from('channel_members').select('user_id, role, joined_at, channels(created_by, kind)').eq('channel_id', channelId)
  if (error) throw error
  return data.map(({ channels, ...member }) => ({ ...member, creator: channels?.kind !== 'dm' && channels?.created_by === member.user_id }))
}

/**
 * Moves my read marker in a conversation to the newest message I have seen (O1): the server's
 * time on that message, never backwards, never past its clock. Returns where it is now.
 */
export async function markRead(channelId: string, through: string): Promise<string> {
  const { data, error } = await supabase.rpc('mark_read', { p_channel_id: channelId, p_through: through })
  if (error) throw error
  return data
}
