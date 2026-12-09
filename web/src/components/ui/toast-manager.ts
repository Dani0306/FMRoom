import { Toast as BaseToast } from '@base-ui/react/toast'

export type ToastTone = 'neutral' | 'danger'

// The manager is tiny (0.3 kB) and lives in the first-screen code; the toaster that draws
// toasts (Toast.tsx, 11 kB) loads lazily beside the page. Base UI's manager hands each toast
// to whoever is listening at that moment, so one shown before the toaster has loaded would be
// lost: those wait here until the toaster says it is ready.
export const toastManager = BaseToast.createToastManager()

type ToastOptions = Parameters<typeof toastManager.add>[0]
let ready = false
const waiting: ToastOptions[] = []

/** Shows a short message that goes away by itself. Errors stay until dismissed. */
export function showToast({ title, description, tone = 'neutral' }: { title: string; description?: string; tone?: ToastTone }) {
  const options: ToastOptions = { title, description, type: tone, timeout: tone === 'danger' ? 0 : undefined }
  if (ready) toastManager.add(options)
  else waiting.push(options)
}

/** Called by the toaster once it listens: shows what waited, then shows toasts as they come. */
export function toasterReady(): () => void {
  ready = true
  for (const options of waiting.splice(0)) toastManager.add(options)
  return () => {
    ready = false
  }
}
