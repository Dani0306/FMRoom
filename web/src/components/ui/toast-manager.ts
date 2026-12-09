import { Toast as BaseToast } from '@base-ui/react/toast'

export type ToastTone = 'neutral' | 'danger'

// The manager is tiny (0.3 kB) and lives in the first-screen code; the toaster that draws
// toasts (Toast.tsx, 11 kB) loads lazily beside the page. A toast added in the first moments,
// before the toaster has loaded, may not be shown.
export const toastManager = BaseToast.createToastManager()

/** Shows a short message that goes away by itself. Errors stay until dismissed. */
export function showToast({ title, description, tone = 'neutral' }: { title: string; description?: string; tone?: ToastTone }) {
  toastManager.add({ title, description, type: tone, timeout: tone === 'danger' ? 0 : undefined })
}
