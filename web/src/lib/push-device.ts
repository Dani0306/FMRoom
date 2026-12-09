// This device's push subscription (O4), with the browser's own APIs only: no Supabase here, so
// the cache's owner logic (lib/query.ts) can end it when the person signs out or changes.

/** The browser's subscription on this device, if any. Never asks for permission. */
export async function deviceSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager?.getSubscription()) ?? null
}

/**
 * Ends this device's subscription, so no push for the person who signed out can reach whoever
 * uses the browser next. Its row, if the server still has it, dies at the first push (410).
 */
export async function unsubscribeDevice(): Promise<void> {
  try {
    await (await deviceSubscription())?.unsubscribe()
  } catch {
    // Nothing to end, or the browser refused: the push service still answers 410 later.
  }
}
