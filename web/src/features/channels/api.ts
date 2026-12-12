import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only channels file that talks to Supabase.

type Returned = Database['public']['Functions']['my_channels']['Returns'][number]

/** Columns of my_channels() that can be empty. Postgres keeps no "not null" for a function's
 *  columns, so the generator types them all as present; these are the ones the SQL can leave empty. */
type Nullable = 'name' | 'topic' | 'archived_at' | 'last_message_at' | 'dm_user_id' | 'last_message_preview' | 'last_message_author_id'

/** One row of my_channels(): a channel or direct message I am in, with what the sidebar shows. */
export type MyChannel = Omit<Returned, Nullable> & { [K in Nullable]: Returned[K] | null }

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
