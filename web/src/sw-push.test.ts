import { describe, expect, it, vi } from 'vitest'
import { notificationFor, openFromNotification, readPush } from './sw-push.ts'

const id = '6b1c0f4e-2f7e-4a0b-8a39-51c2f1d7e001'

describe('the notification for a push', () => {
  it('shows the server\'s text, one per conversation, and remembers where it leads', () => {
    const { title, options } = notificationFor({ title: 'Ana en #general', body: '@beto mira esto', channel_id: id, tag: id })
    expect(title).toBe('Ana en #general')
    expect(options).toMatchObject({ body: '@beto mira esto', tag: id, renotify: true, data: { url: `/c/${id}`, channelId: id } })
  })
  it('still shows something for a payload it cannot read', () => {
    expect(notificationFor(null)).toMatchObject({ title: 'FMRoom', options: { data: { url: '/', channelId: null } } })
    expect(notificationFor({ title: 'x', channel_id: '../admin' })).toMatchObject({ title: 'FMRoom' })
  })
  it('reads JSON, and takes anything else as no payload', () => {
    expect(readPush({ data: { json: () => ({ a: 1 }) } })).toEqual({ a: 1 })
    expect(readPush({ data: { json: () => { throw new SyntaxError('no') } } })).toBeNull()
    expect(readPush({ data: null })).toBeNull()
  })
})

describe('pressing a notification', () => {
  const windowClient = (over: object = {}) => ({ focused: false, visibilityState: 'hidden', focus: vi.fn(async () => {}), postMessage: vi.fn(), ...over })

  it('brings the open app forward and asks it to open the conversation', async () => {
    const hidden = windowClient()
    const focused = windowClient({ focused: true })
    const clients = { matchAll: vi.fn(async () => [hidden, focused]), openWindow: vi.fn(async () => null) }
    await openFromNotification(clients, { url: `/c/${id}`, channelId: id })
    expect(focused.focus).toHaveBeenCalled()
    expect(focused.postMessage).toHaveBeenCalledWith({ type: 'OPEN_CHANNEL', channelId: id })
    expect(hidden.focus).not.toHaveBeenCalled()
    expect(clients.openWindow).not.toHaveBeenCalled()
  })
  it('opens a window at the conversation when no app is open', async () => {
    const clients = { matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => null) }
    await openFromNotification(clients, { url: `/c/${id}`, channelId: id })
    expect(clients.openWindow).toHaveBeenCalledWith(`/c/${id}`)
  })
  it('never opens an address outside the app', async () => {
    const clients = { matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => null) }
    await openFromNotification(clients, { url: 'https://evil.example/', channelId: id })
    expect(clients.openWindow).toHaveBeenCalledWith('/')
  })
})
