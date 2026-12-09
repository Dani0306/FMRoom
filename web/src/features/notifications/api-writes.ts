import { supabase } from '@/lib/supabase.ts'

// This device's subscription in the database (O4), written after a press in Settings.

export type PushErrorKind = 'refused' | 'network' | 'unknown'

export class PushFailed extends Error {
  readonly kind: PushErrorKind
  constructor(kind: PushErrorKind) {
    super(`Push setting failed: ${kind}`)
    this.kind = kind
  }
}

function fail(error: { code?: string; message: string }): never {
  if (error.code === '42501' || error.code === '23514') throw new PushFailed('refused')
  if (error.message.includes('Failed to fetch')) throw new PushFailed('network')
  throw new PushFailed('unknown')
}

/** base64url with no padding, whatever the browser gave. */
const base64Url = (text: string) => text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/**
 * Saves this device's subscription for me. 'taken': the address is already stored for someone
 * else (a previous person on this browser), so the caller subscribes again for a new one.
 */
export async function saveSubscription(myId: string, subscription: PushSubscriptionJSON): Promise<'saved' | 'taken'> {
  const { endpoint, keys } = subscription
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new PushFailed('unknown')
  const { error } = await supabase.from('push_subscriptions').insert({
    user_id: myId,
    endpoint,
    p256dh: base64Url(keys.p256dh),
    auth: base64Url(keys.auth),
    user_agent: navigator.userAgent.slice(0, 512),
  })
  if (!error) return 'saved'
  if (error.code !== '23505') fail(error)
  // Already stored: mine (I see only my own rows), or someone else's.
  const { data, error: readError } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint)
  if (readError) fail(readError)
  return data && data.length > 0 ? 'saved' : 'taken'
}

export async function deleteSubscription(endpoint: string): Promise<void> {
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
  if (error) fail(error)
}
