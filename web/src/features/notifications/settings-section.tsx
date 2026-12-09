import { useEffect, useState } from 'react'
import { showToast } from '@/components/ui/toast-manager.ts'
import { useT } from '@/lib/i18n/index.ts'
import { DeviceNotifications } from './components/DeviceNotifications.tsx'
import type { DeviceState } from './device.ts'
import { deviceState, turnOff, turnOn } from './device-push.ts'

/**
 * This device's notifications in Settings (O4). The permission is asked inside the press, never
 * on load; the state is read again when the window comes back (allowed in the browser's settings).
 */
export function NotificationsSection({ myId }: { myId: string | null }) {
  const t = useT()
  const [state, setState] = useState<DeviceState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const read = () =>
      void deviceState()
        .then((next) => live && setState(next))
        .catch(() => live && setState('unsupported'))
    read()
    window.addEventListener('focus', read)
    return () => {
      live = false
      window.removeEventListener('focus', read)
    }
  }, [])

  function change(on: boolean) {
    if (!myId || busy) return
    // Asked here, in the press itself: some browsers refuse a request made after it.
    const permission = on ? (Notification.permission === 'granted' ? Promise.resolve<NotificationPermission>('granted') : Notification.requestPermission()) : null
    setBusy(true)
    const work = permission ? turnOn(myId, permission) : turnOff()
    work
      .then(setState)
      .catch(() => showToast({ title: t(on ? 'push.failedOn' : 'push.failedOff') }))
      .finally(() => setBusy(false))
  }

  // Until I am known there is nothing to save under: the switch waits rather than ignoring a press.
  return <DeviceNotifications state={state} busy={busy || !myId} onChange={change} />
}
