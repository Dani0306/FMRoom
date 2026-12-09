import { useRegisterSW } from 'virtual:pwa-register/react'
import { useT } from '@/lib/i18n/index.ts'

// A new version waits until the person presses Reload: a deploy never swaps the app
// under someone who is typing. D1 restyles this bar.
export function UpdatePrompt() {
  const t = useT()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div role="status" className="flex items-center justify-between gap-4 border-b px-4 py-2">
      <span>{t('update.ready')}</span>
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="min-h-11 rounded border px-4 font-medium"
      >
        {t('update.reload')}
      </button>
    </div>
  )
}
