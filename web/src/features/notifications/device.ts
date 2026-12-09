// Can this device receive notifications, and what stands in the way (O4)? Pure: the browser's
// facts come in, a state goes out, so each case is tested without a browser.

export type Environment = {
  userAgent: string
  maxTouchPoints: number
  /** Opened as the installed app (Home Screen), not in a browser tab. */
  standalone: boolean
  hasServiceWorker: boolean
  hasPush: boolean
  hasNotification: boolean
  hasVapidKey: boolean
}

/** What the settings section shows: install first, cannot, blocked, or a switch (off or on). */
export type DeviceState = 'install' | 'unsupported' | 'blocked' | 'off' | 'on'

/** An iPhone or iPad. An iPad's Safari says "Macintosh", but a Mac has no touch screen. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}

/** Before asking the browser about a subscription: is there anything to switch? */
export function baseState(environment: Environment, permission: NotificationPermission | null): 'install' | 'unsupported' | 'blocked' | 'ready' {
  // On an iPhone, push exists only in the installed app (WebKit); the tab cannot even ask.
  if (isAppleMobile(environment.userAgent, environment.maxTouchPoints) && !environment.standalone) return 'install'
  if (!environment.hasServiceWorker || !environment.hasPush || !environment.hasNotification || !environment.hasVapidKey) return 'unsupported'
  if (permission === 'denied') return 'blocked'
  return 'ready'
}

export function readEnvironment(): Environment {
  const nav = navigator as Navigator & { standalone?: boolean }
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true,
    hasServiceWorker: 'serviceWorker' in nav,
    hasPush: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    hasVapidKey: Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY),
  }
}

export function currentPermission(): NotificationPermission | null {
  return 'Notification' in window ? Notification.permission : null
}
