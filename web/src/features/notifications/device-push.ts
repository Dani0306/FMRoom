import { deviceSubscription, unsubscribeDevice } from '@/lib/push-device.ts'
import { deleteSubscription, PushFailed, saveSubscription } from './api-writes.ts'
import { baseState, currentPermission, readEnvironment, type DeviceState } from './device.ts'

// Turning this device's notifications on and off (O4). Loaded with Settings, and after the
// first paint to keep a subscription stored; never in the first screen.

function applicationServerKey(): Uint8Array<ArrayBuffer> {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''
  const binary = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const found = await navigator.serviceWorker.getRegistration()
  if (!found) throw new PushFailed('unknown')
  return found
}

async function subscribe(where: ServiceWorkerRegistration): Promise<PushSubscription> {
  return where.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() })
}

/** This device's state, as Settings shows it. */
export async function deviceState(): Promise<DeviceState> {
  const base = baseState(readEnvironment(), currentPermission())
  if (base !== 'ready') return base
  if (currentPermission() !== 'granted') return 'off'
  return (await deviceSubscription()) ? 'on' : 'off'
}

/**
 * On, after the person pressed the switch. `permission` is the browser's answer, asked inside
 * the press (an iPhone and some browsers refuse a request made later). A dismissed prompt is off.
 */
export async function turnOn(myId: string, permission: Promise<NotificationPermission>): Promise<DeviceState> {
  const answer = await permission
  if (answer === 'denied') return 'blocked'
  if (answer !== 'granted') return 'off'
  const where = await registration()
  let subscription = (await where.pushManager.getSubscription()) ?? (await subscribe(where))
  if ((await saveSubscription(myId, subscription.toJSON())) === 'taken') {
    // Another person's address on this browser: a new one is mine.
    await subscription.unsubscribe()
    subscription = await subscribe(where)
    if ((await saveSubscription(myId, subscription.toJSON())) === 'taken') throw new PushFailed('refused')
  }
  return 'on'
}

/** Off: the server forgets this device first, then the browser ends the subscription. */
export async function turnOff(): Promise<DeviceState> {
  const subscription = await deviceSubscription()
  if (subscription) {
    await deleteSubscription(subscription.endpoint)
    await subscription.unsubscribe()
  }
  return 'off'
}

/** Before a deliberate sign-out: forget this device, even offline (its row then dies at a 410). */
export async function forgetThisDevice(): Promise<void> {
  const subscription = await deviceSubscription().catch(() => null)
  if (!subscription) return
  await deleteSubscription(subscription.endpoint).catch(() => {})
  await unsubscribeDevice()
}

/**
 * After the first paint: a device that has notifications on keeps its row (a browser may
 * replace a subscription, and the server may have dropped a dead one). Quiet on failure.
 */
export async function keepDeviceSubscribed(myId: string): Promise<void> {
  if (currentPermission() !== 'granted') return
  const subscription = await deviceSubscription()
  if (!subscription) return
  try {
    if ((await saveSubscription(myId, subscription.toJSON())) === 'taken') await subscription.unsubscribe()
  } catch {
    // Tried again on the next open.
  }
}
