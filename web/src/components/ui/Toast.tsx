import { Toast as BaseToast } from '@base-ui/react/toast'
import { X } from 'lucide-react'
import { useEffect } from 'react'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { IconButton } from './IconButton.tsx'
import { floatingSurface } from './overlay.ts'
import { toasterReady, toastManager } from './toast-manager.ts'

/**
 * Draws the toasts. Mounted once beside the page, loaded lazily (see __root.tsx); anything
 * shows a toast with `showToast()` from toast-manager.ts.
 */
export default function Toaster() {
  // A parent's effect runs after its children's: by now the Provider below listens.
  useEffect(() => toasterReady(), [])
  return (
    <BaseToast.Provider toastManager={toastManager} limit={3} timeout={5000}>
      <BaseToast.Portal>
        <BaseToast.Viewport className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-(--dialog-width) flex-col-reverse gap-2 outline-none md:right-6 md:left-auto md:mx-0">
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  )
}

function ToastList() {
  const t = useT()
  const { toasts } = BaseToast.useToastManager()
  return toasts.map((toast) => (
    <BaseToast.Root
      key={toast.id}
      toast={toast}
      className={cx(
        'flex items-start gap-3 p-3 pl-4',
        floatingSurface,
        toast.type === 'danger' && 'border-danger',
        'transition-[opacity,translate] duration-(--duration) ease-out',
        'data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 data-limited:hidden',
      )}
    >
      <BaseToast.Content className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
        <BaseToast.Title className={cx('text-body font-semibold', toast.type === 'danger' && 'text-danger')} />
        <BaseToast.Description className="text-small text-muted" />
      </BaseToast.Content>
      <BaseToast.Close render={<IconButton icon={X} label={t('common.dismiss')} size="sm" />} />
    </BaseToast.Root>
  ))
}
