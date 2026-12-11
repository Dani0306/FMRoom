import { afterEach, describe, expect, it, vi } from 'vitest'

// A fake channel per topic: records its broadcast handler and the subscribe callback.
type Fake = { topic: string; onBroadcast?: (message: { event: string; payload?: unknown }) => void; status?: (s: string) => void }
const channels: Fake[] = []
const supabase = vi.hoisted(() => {
  // The session's events, which the app hears through onAuthStateChange (P3: a renewal after
  // being offline resyncs).
  const authListeners = new Set<(event: string) => void>()
  return {
    channel: vi.fn(),
    removeChannel: vi.fn(async () => 'ok'),
    authListeners,
    auth: {
      onAuthStateChange: (listener: (event: string) => void) => {
        authListeners.add(listener)
        return { data: { subscription: { unsubscribe: () => authListeners.delete(listener) } } }
      },
    },
  }
})
supabase.channel.mockImplementation((topic: string, options: unknown) => {
  const fake: Fake = { topic }
  channels.push(fake)
  const channel = {
    options,
    on: (_type: string, _filter: unknown, handler: Fake['onBroadcast']) => {
      fake.onBroadcast = handler
      return channel
    },
    subscribe: (callback: Fake['status']) => {
      fake.status = callback
      return channel
    },
  }
  return channel
})
vi.mock('./supabase.ts', () => ({ supabase }))
const { joinedTopicCount, listen, onResync, startRealtime, stopRealtime } = await import('./realtime.ts')

afterEach(() => {
  stopRealtime()
  channels.length = 0
  supabase.channel.mockClear()
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('realtime', () => {
  it('joins each registered topic once, as private', () => {
    const stop = listen('directory', 'profile_changed', () => {})
    startRealtime()
    startRealtime()
    expect(supabase.channel).toHaveBeenCalledOnce()
    expect(supabase.channel).toHaveBeenCalledWith('directory', { config: { private: true } })
    stop()
  })

  it('hands each event to the handlers of that event only', () => {
    const changed = vi.fn()
    const other = vi.fn()
    const stops = [listen('directory', 'profile_changed', changed), listen('directory', 'something_else', other)]
    startRealtime()
    channels[0]!.onBroadcast!({ event: 'profile_changed', payload: { id: 'a' } })
    expect(changed).toHaveBeenCalledWith({ id: 'a' })
    expect(other).not.toHaveBeenCalled()
    stops.forEach((stop) => stop())
  })

  it('asks for a resync on a rejoin, not on the first join', async () => {
    const resync = vi.fn()
    const stops = [listen('directory', 'profile_changed', () => {}), onResync(resync)]
    startRealtime()
    channels[0]!.status!('SUBSCRIBED')
    await tick()
    expect(resync).not.toHaveBeenCalled()
    channels[0]!.status!('CHANNEL_ERROR')
    channels[0]!.status!('SUBSCRIBED')
    await tick()
    expect(resync).toHaveBeenCalledOnce()
    stops.forEach((stop) => stop())
  })

  it('makes one resync when several topics rejoin together', async () => {
    const resync = vi.fn()
    const stops = [listen('directory', 'e', () => {}), listen('user:1', 'e', () => {}), onResync(resync)]
    startRealtime()
    for (const channel of channels) channel.status!('SUBSCRIBED')
    for (const channel of channels) channel.status!('SUBSCRIBED')
    await tick()
    expect(resync).toHaveBeenCalledOnce()
    stops.forEach((stop) => stop())
  })

  it('leaves a topic once nothing listens to it, and keeps one something still listens to', () => {
    supabase.removeChannel.mockClear()
    const stopA = listen('channel:a', 'channel_changed', () => {})
    const stopA2 = listen('channel:a', 'message_created', () => {})
    const stopB = listen('channel:b', 'channel_changed', () => {})
    startRealtime()
    expect(joinedTopicCount()).toBe(2)
    stopA()
    expect(joinedTopicCount()).toBe(2)
    stopA2()
    expect(joinedTopicCount()).toBe(1)
    expect(supabase.removeChannel).toHaveBeenCalledOnce()
    stopB()
    expect(joinedTopicCount()).toBe(0)
  })

  it('leaves every topic when stopped', () => {
    const stop = listen('directory', 'profile_changed', () => {})
    startRealtime()
    stopRealtime()
    expect(supabase.removeChannel).toHaveBeenCalled()
    stop()
  })

  it('resyncs when the session renews after the device went offline, not on a routine renewal (P3)', async () => {
    const resync = vi.fn()
    const stops = [listen('directory', 'profile_changed', () => {}), onResync(resync)]
    startRealtime()
    const renewed = () => supabase.authListeners.forEach((listener) => listener('TOKEN_REFRESHED'))

    renewed()
    await tick()
    expect(resync).not.toHaveBeenCalled()

    window.dispatchEvent(new Event('offline'))
    renewed()
    await tick()
    expect(resync).toHaveBeenCalledOnce()

    // Once: the next routine renewal asks nothing.
    renewed()
    await tick()
    expect(resync).toHaveBeenCalledOnce()
    stops.forEach((stop) => stop())
  })

  it('stops listening to the session when stopped', () => {
    startRealtime()
    expect(supabase.authListeners.size).toBe(1)
    stopRealtime()
    expect(supabase.authListeners.size).toBe(0)
  })
})
