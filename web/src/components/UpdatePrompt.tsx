import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/components/ui/Button.tsx'
import { useT } from '@/lib/i18n/index.ts'

// A new version waits until the person presses Reload: a deploy never swaps the app
// under someone who is typing.
export function UpdatePrompt() {
  const t = useT()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-4 border-b border-divider bg-surface-soft px-4 py-1.5 text-small"
    >
      <span>{t('update.ready')}</span>
      <Button size="sm" onClick={() => void updateServiceWorker(true)}>
        {t('update.reload')}
      </Button>
    </div>
  )
}
