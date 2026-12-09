import { supabase } from '@/lib/supabase.ts'
import type { BrowseChannel, MyChannel } from './api.ts'

// Channels writes: each happens after a press, so this file loads with what makes it (the
// create dialog), never with the app shell.

export type CreateChannelErrorKind = 'taken' | 'invalid' | 'network' | 'unknown'

export class CreateChannelFailed extends Error {
  readonly kind: CreateChannelErrorKind
  constructor(kind: CreateChannelErrorKind) {
    super(`Create channel failed: ${kind}`)
    this.kind = kind
  }
}

export type NewChannel = { id: string; kind: 'public' | 'private'; name: string; topic: string | null }

/**
 * Creates a channel with an id made here. No RETURNING: the new row would be checked against
 * the read rule before the trigger makes me its member (C1). The trigger makes me its admin.
 */
export async function createChannel(channel: NewChannel): Promise<void> {
  const { error } = await supabase.from('channels').insert(channel)
  if (!error) return
  if (error.code === '23505') throw new CreateChannelFailed('taken')
  if (error.code === '23514' || error.code === '22001') throw new CreateChannelFailed('invalid')
  if (error.message.includes('Failed to fetch')) throw new CreateChannelFailed('network')
  throw new CreateChannelFailed('unknown')
}

/** The row my_channels() will return for a channel I just created: written into the cache at once. */
export function createdRow(channel: NewChannel, now: Date): MyChannel {
  const at = now.toISOString()
  return {
    id: channel.id,
    kind: channel.kind,
    name: channel.name,
    topic: channel.topic,
    archived_at: null,
    last_message_at: null,
    role: 'admin',
    notify: 'mentions',
    last_read_at: at,
    joined_at: at,
    dm_user_id: null,
    member_count: 1,
    last_message_preview: null,
    last_message_author_id: null,
    unread_count: 0,
    mention_count: 0,
  }
}

export class JoinFailed extends Error {
  readonly kind: 'network' | 'refused'
  constructor(kind: 'network' | 'refused') {
    super(`Join failed: ${kind}`)
    this.kind = kind
  }
}

/** Joins a public channel myself (C1's policy: public, not archived, me, active). */
export async function joinChannel(channelId: string, myId: string): Promise<void> {
  const { error } = await supabase.from('channel_members').insert({ channel_id: channelId, user_id: myId })
  if (!error) return
  throw new JoinFailed(error.message.includes('Failed to fetch') ? 'network' : 'refused')
}

/** The row my_channels() will return for a channel I just joined. */
export function joinedRow(channel: BrowseChannel, now: Date): MyChannel {
  const at = now.toISOString()
  return {
    id: channel.id,
    kind: 'public',
    name: channel.name,
    topic: channel.topic,
    archived_at: null,
    last_message_at: null,
    role: 'member',
    notify: 'mentions',
    last_read_at: at,
    joined_at: at,
    dm_user_id: null,
    member_count: channel.member_count + 1,
    last_message_preview: null,
    last_message_author_id: null,
    unread_count: 0,
    mention_count: 0,
  }
}

// --- Members and settings (C5). The policies and triggers decide; these only ask. ---

export type ChannelActionErrorKind = 'last_admin' | 'taken' | 'refused' | 'network' | 'unknown'

export class ChannelActionFailed extends Error {
  readonly kind: ChannelActionErrorKind
  constructor(kind: ChannelActionErrorKind) {
    super(`Channel action failed: ${kind}`)
    this.kind = kind
  }
}

function fail(error: { code?: string; hint?: string | null; message: string }): never {
  if (error.hint === 'last_channel_admin') throw new ChannelActionFailed('last_admin')
  if (error.code === '23505') throw new ChannelActionFailed('taken')
  if (error.code === '42501') throw new ChannelActionFailed('refused')
  if (error.message.includes('Failed to fetch')) throw new ChannelActionFailed('network')
  throw new ChannelActionFailed('unknown')
}

export async function addToChannel(channelId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('channel_members').insert({ channel_id: channelId, user_id: userId })
  if (error) fail(error)
}

/** Removes a person, or me (leaving). */
export async function removeFromChannel(channelId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', userId)
  if (error) fail(error)
}

export async function setChannelRole(channelId: string, userId: string, role: 'admin' | 'member'): Promise<void> {
  const { error } = await supabase.from('channel_members').update({ role }).eq('channel_id', channelId).eq('user_id', userId)
  if (error) fail(error)
}

/**
 * My notification level in a conversation (O3). Only my own row: the guard trigger refuses anyone
 * else's, and the policy does not even show it to them. A row that did not change (I am no longer
 * in it, or not active) is a refusal.
 */
export async function setNotify(channelId: string, myId: string, notify: 'all' | 'mentions' | 'none'): Promise<void> {
  const { data, error } = await supabase
    .from('channel_members')
    .update({ notify })
    .eq('channel_id', channelId)
    .eq('user_id', myId)
    .select('notify')
  if (error) fail(error)
  if (!data || data.length === 0) throw new ChannelActionFailed('refused')
}

export type ChannelChanges = { name: string; topic: string | null; kind: 'public' | 'private' }

export async function updateChannel(channelId: string, changes: ChannelChanges): Promise<void> {
  const { error } = await supabase.from('channels').update(changes).eq('id', channelId)
  if (error) fail(error)
}

/** Archives: the database stamps its own time whatever is sent (C1). */
export async function archiveChannel(channelId: string): Promise<void> {
  const { error } = await supabase.from('channels').update({ archived_at: new Date().toISOString() }).eq('id', channelId)
  if (error) fail(error)
}

export type OpenDmErrorKind = 'not_active' | 'network' | 'unknown'

export class OpenDmFailed extends Error {
  readonly kind: OpenDmErrorKind
  constructor(kind: OpenDmErrorKind) {
    super(`Open direct message failed: ${kind}`)
    this.kind = kind
  }
}

/**
 * The direct message with a person: theirs and mine if it exists, else made with both of us (M3).
 * Run as the caller; two people opening it at once get the same one.
 */
export async function openDm(personId: string): Promise<string> {
  const { data, error } = await supabase.rpc('open_dm', { p_user_id: personId })
  if (!error) return data
  if (error.code === '22023') throw new OpenDmFailed('not_active')
  if (error.message.includes('Failed to fetch')) throw new OpenDmFailed('network')
  throw new OpenDmFailed('unknown')
}

/** The row my_channels() will return for a direct message I just started: written into the cache at once. */
export function dmRow(id: string, personId: string, now: Date): MyChannel {
  const at = now.toISOString()
  return {
    id,
    kind: 'dm',
    name: null,
    topic: null,
    archived_at: null,
    last_message_at: null,
    role: 'member',
    notify: 'all',
    last_read_at: at,
    joined_at: at,
    dm_user_id: personId,
    member_count: 2,
    last_message_preview: null,
    last_message_author_id: null,
    unread_count: 0,
    mention_count: 0,
  }
}
