import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase.ts'

// The one socket. Features register what they listen to and what to refetch; this file joins
// the topics, hands each event to its handlers, and asks for a resync when events may have
// been missed. It draws nothing and writes no cache itself.
//
// Live events are a speed-up, never the record: delivery is not guaranteed (a sleeping phone,
// a tunnel, a server restart), so after every rejoin each feature refetches what it registered
// with onResync(). A return to the tab is TanStack Query's own refetch-on-focus, which refetches
// every query on screen; doing it here too would send each request twice.

type Handler = (payload: unknown) => void

const handlers = new Map<string, Map<string, Set<Handler>>>()
const resyncHandlers = new Set<() => void>()
const channels = new Map<string, RealtimeChannel>()
let running = false
let resyncTimer: ReturnType<typeof setTimeout> | null = null
let stopWatchingSession: (() => void) | null = null

/** Calls `handler` with each `event` on `topic`. Returns a function that stops listening. */
export function listen(topic: string, event: string, handler: Handler): () => void {
  let byEvent = handlers.get(topic)
  if (!byEvent) handlers.set(topic, (byEvent = new Map()))
  let set = byEvent.get(event)
  if (!set) byEvent.set(event, (set = new Set()))
  set.add(handler)
  if (running) join(topic)
  return () => {
    set.delete(handler)
    if (set.size === 0) byEvent.delete(event)
    // Nothing listens to this topic any more: leave it. A connection may join at most 100 topics.
    if (byEvent.size === 0) {
      handlers.delete(topic)
      leave(topic)
    }
  }
}

/** How many topics this socket has joined (Realtime allows 100 per connection). */
export function joinedTopicCount(): number {
  return channels.size
}

/** Calls `handler` whenever events may have been missed. Returns a function that stops it. */
export function onResync(handler: () => void): () => void {
  resyncHandlers.add(handler)
  return () => {
    resyncHandlers.delete(handler)
  }
}

/**
 * Back from more than five minutes offline (P3, Definition of done 18), the access token has
 * expired: the refetch on reconnect is refused (401), and supabase-js renews the session only
 * after a failed renewal's cooldown (a minute, REFRESH_FAILURE_COOLDOWN_MS in auth-js). Waiting
 * for a topic to rejoin after that took 48 s in all; resyncing on the renewal itself saves the
 * socket's wait. The topics rejoin on their own (realtime-js retries until the new token is
 * accepted): forcing a rejoin piled duplicate joins on the server, which closed them all (P3).
 * Only after the device went offline: a routine renewal every few minutes must not
 * refetch everything.
 */
function watchSession(): () => void {
  let missed = false
  const offline = () => {
    missed = true
  }
  window.addEventListener('offline', offline)
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event !== 'TOKEN_REFRESHED' || !missed || !navigator.onLine) return
    missed = false
    requestResync()
  })
  return () => {
    window.removeEventListener('offline', offline)
    data.subscription.unsubscribe()
  }
}

/** Joins every registered topic. Safe to call twice. */
export function startRealtime(): void {
  if (running) return
  running = true
  stopWatchingSession = watchSession()
  for (const topic of handlers.keys()) join(topic)
}

/** Leaves every topic: on sign-out, or when the app shell goes away. */
export function stopRealtime(): void {
  if (!running) return
  running = false
  stopWatchingSession?.()
  stopWatchingSession = null
  if (resyncTimer) clearTimeout(resyncTimer)
  resyncTimer = null
  for (const channel of channels.values()) void supabase.removeChannel(channel)
  channels.clear()
}

function join(topic: string) {
  if (channels.has(topic)) return
  // Private: Realtime checks the policies on realtime.messages before letting the socket in.
  // supabase-js gives the socket the signed-in person's token and renews it on each refresh.
  const channel = supabase.channel(topic, { config: { private: true } })
  channel.on('broadcast', { event: '*' }, (message: { event: string; payload?: unknown }) => {
    for (const handler of handlers.get(topic)?.get(message.event) ?? []) handler(message.payload)
  })
  let joinedBefore = false
  channel.subscribe((status) => {
    if (status !== 'SUBSCRIBED') return
    // The first join follows the app's own first fetch; every later one is a reconnect.
    if (joinedBefore) requestResync()
    joinedBefore = true
  })
  channels.set(topic, channel)
}

function leave(topic: string) {
  const channel = channels.get(topic)
  if (!channel) return
  channels.delete(topic)
  void supabase.removeChannel(channel)
}

/** Several topics rejoining at once after one reconnect make one resync, not one each. */
export function requestResync(): void {
  if (resyncTimer) return
  resyncTimer = setTimeout(() => {
    resyncTimer = null
    for (const handler of resyncHandlers) handler()
  }, 0)
}
