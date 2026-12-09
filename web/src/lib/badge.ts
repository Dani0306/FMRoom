// The app's icon badge (O1): the unread total, where the device allows it (an installed app in
// Chrome or Edge on a computer; a Home Screen app on an iPhone, with notification permission).
// Elsewhere there is no `setAppBadge`, and nothing happens.

type Badging = { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }

let shown: number | null = null

export function setBadge(total: number): void {
  const badging = navigator as Navigator & Badging
  if (!badging.setAppBadge || total === shown) return
  shown = total
  const done = total > 0 ? badging.setAppBadge(total) : (badging.clearAppBadge?.() ?? badging.setAppBadge(0))
  // Refused (not installed, no permission): the sidebar still says it.
  void done.catch(() => {})
}
