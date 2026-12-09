import { afterEach, describe, expect, it, vi } from 'vitest'

const writes = vi.hoisted(() => ({
  saveSubscription: vi.fn(async (): Promise<'saved' | 'taken'> => 'saved'),
  deleteSubscription: vi.fn(async () => {}),
  PushFailed: class PushFailed extends Error {},
}))
vi.mock('./api-writes.ts', () => writes)
vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8')
const { turnOff, turnOn } = await import('./device-push.ts')

const subscription = (endpoint: string) => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'k', auth: 'a' } }), unsubscribe: vi.fn(async () => true) })
function browserWith(existing: ReturnType<typeof subscription> | null, fresh: ReturnType<typeof subscription>[]) {
  const pushManager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => fresh.shift()) }
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: { getRegistration: async () => ({ pushManager }) } })
  return pushManager
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('turning notifications on', () => {
  it('a dismissed or refused prompt subscribes nothing', async () => {
    const pushManager = browserWith(null, [])
    expect(await turnOn('ana', Promise.resolve('default'))).toBe('off')
    expect(await turnOn('ana', Promise.resolve('denied'))).toBe('blocked')
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('subscribes with our key and saves it for me', async () => {
    const pushManager = browserWith(null, [subscription('https://fcm.googleapis.com/fcm/send/1')])
    expect(await turnOn('ana', Promise.resolve('granted'))).toBe('on')
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) })
    expect(writes.saveSubscription).toHaveBeenCalledWith('ana', expect.objectContaining({ endpoint: 'https://fcm.googleapis.com/fcm/send/1' }))
  })

  it("an address someone else left on this browser is ended, and a new one saved", async () => {
    const old = subscription('https://fcm.googleapis.com/fcm/send/old')
    browserWith(old, [subscription('https://fcm.googleapis.com/fcm/send/new')])
    writes.saveSubscription.mockResolvedValueOnce('taken')
    expect(await turnOn('ana', Promise.resolve('granted'))).toBe('on')
    expect(old.unsubscribe).toHaveBeenCalled()
    expect(writes.saveSubscription).toHaveBeenLastCalledWith('ana', expect.objectContaining({ endpoint: 'https://fcm.googleapis.com/fcm/send/new' }))
  })
})

describe('turning notifications off', () => {
  it('the server forgets the device before the browser ends it; a failure keeps it on', async () => {
    const current = subscription('https://fcm.googleapis.com/fcm/send/1')
    browserWith(current, [])
    expect(await turnOff()).toBe('off')
    expect(writes.deleteSubscription).toHaveBeenCalledWith('https://fcm.googleapis.com/fcm/send/1')
    expect(current.unsubscribe).toHaveBeenCalled()

    const kept = subscription('https://fcm.googleapis.com/fcm/send/2')
    browserWith(kept, [])
    writes.deleteSubscription.mockRejectedValueOnce(new Error('offline'))
    await expect(turnOff()).rejects.toThrow()
    expect(kept.unsubscribe).not.toHaveBeenCalled()
  })
})
