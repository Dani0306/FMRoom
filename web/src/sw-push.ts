// What the worker does with a push and with a press on its notification (O4), as plain
// functions so they are tested without a worker. The worker has no session and no dictionaries:
// the server sends the text finished, in the receiver's language.

export type ShownNotification = {
  title: string
  options: NotificationOptions & { renotify?: boolean; data: { url: string; channelId: string | null } }
}

const ICON = '/pwa-192x192.png'
const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)

/**
 * The notification for a push. A push must always show one (Safari takes the subscription away
 * otherwise), so a payload that cannot be read still shows the app's name.
 */
export function notificationFor(data: unknown): ShownNotification {
  const payload = (data ?? {}) as { title?: unknown; body?: unknown; channel_id?: unknown; tag?: unknown }
  if (typeof payload.title === 'string' && payload.title && isId(payload.channel_id)) {
    return {
      title: payload.title,
      options: {
        body: typeof payload.body === 'string' ? payload.body : '',
        icon: ICON,
        // One notification per conversation: a newer message replaces it, and still alerts.
        tag: typeof payload.tag === 'string' ? payload.tag : payload.channel_id,
        renotify: true,
        data: { url: `/c/${payload.channel_id}`, channelId: payload.channel_id },
      },
    }
  }
  return { title: 'FMRoom', options: { icon: ICON, data: { url: '/', channelId: null } } }
}

/** Reads a push's JSON; anything else is no payload. */
export function readPush(event: { data: { json(): unknown } | null }): unknown {
  try {
    return event.data?.json() ?? null
  } catch {
    return null
  }
}

type WindowLike = { focused?: boolean; visibilityState?: string; focus(): Promise<unknown>; postMessage(message: unknown): void }
type ClientsLike = {
  matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<ReadonlyArray<unknown>>
  openWindow(url: string): Promise<unknown>
}

/**
 * A press on a notification: the open app comes forward and opens the conversation itself (the
 * router moves, nothing reloads); with no app open, a new window opens at its address.
 */
export async function openFromNotification(clients: ClientsLike, data: unknown): Promise<void> {
  const target = (data ?? {}) as { url?: unknown; channelId?: unknown }
  const url = typeof target.url === 'string' && target.url.startsWith('/') ? target.url : '/'
  const windows = (await clients.matchAll({ type: 'window', includeUncontrolled: true })) as WindowLike[]
  const chosen = windows.find((client) => client.focused) ?? windows.find((client) => client.visibilityState === 'visible') ?? windows[0]
  if (!chosen) {
    await clients.openWindow(url)
    return
  }
  await chosen.focus()
  if (isId(target.channelId)) chosen.postMessage({ type: 'OPEN_CHANNEL', channelId: target.channelId })
}
