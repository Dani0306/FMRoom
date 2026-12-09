import { useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

/**
 * The worker asks an open app to show a conversation when its notification is pressed (O4):
 * the router moves, with no reload. And, once the app is idle, a device with notifications on
 * makes sure its subscription is stored (the code for it loads only then).
 */
export function useOpenFromWorker(myId: string | null): void {
  const navigate = useNavigate()
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; channelId?: unknown } | null
      if (data?.type === 'OPEN_CHANNEL' && typeof data.channelId === 'string') {
        void navigate({ to: '/c/$channelId', params: { channelId: data.channelId } })
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])

  useEffect(() => {
    if (!myId || !('Notification' in window) || Notification.permission !== 'granted') return
    const run = () => void import('./device-push.ts').then((module) => module.keepDeviceSubscribed(myId))
    if (window.requestIdleCallback) {
      const handle = window.requestIdleCallback(run)
      return () => window.cancelIdleCallback(handle)
    }
    const handle = window.setTimeout(run, 1500)
    return () => window.clearTimeout(handle)
  }, [myId])
}
