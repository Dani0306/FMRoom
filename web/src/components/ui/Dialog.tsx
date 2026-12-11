import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import { useT } from '@/lib/i18n/index.ts'
import { IconButton } from './IconButton.tsx'
import { backdrop, floatingSurface } from './overlay.ts'

type DialogProps = {
  /** The control that opens it, such as a Button. */
  trigger?: ReactElement
  title: string
  description?: string
  children?: ReactNode
  /** The actions, right-aligned. One primary action at most. */
  footer?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Where focus goes on opening (the first field, say). Default: the first focusable element. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Where focus goes on closing: an element, `false` to leave it (the caller moves it), or a
   *  function asked at that moment. */
  finalFocus?: BaseDialog.Popup.Props['finalFocus']
}

/** For a task that must not be interrupted or needs protected focus; otherwise use a Sheet or the page. */
export function Dialog({ trigger, title, description, children, footer, open, onOpenChange, initialFocus, finalFocus }: DialogProps) {
  const t = useT()
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}>
      {trigger ? <BaseDialog.Trigger render={trigger} /> : null}
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={backdrop} />
        <BaseDialog.Popup
          initialFocus={initialFocus}
          finalFocus={finalFocus}
          className={
            'fixed inset-x-4 top-(--dialog-center) mx-auto flex max-h-(--overlay-max-height) max-w-(--dialog-width) -translate-y-1/2 flex-col gap-4 overflow-y-auto p-5 ' +
            floatingSurface +
            ' transition-[opacity,scale] duration-(--duration) ease-out data-starting-style:scale-97 data-starting-style:opacity-0 data-ending-style:scale-97 data-ending-style:opacity-0'
          }
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <BaseDialog.Title className="text-title font-semibold">{title}</BaseDialog.Title>
              {description ? (
                <BaseDialog.Description className="text-small text-muted">{description}</BaseDialog.Description>
              ) : null}
            </div>
            <BaseDialog.Close render={<IconButton icon={X} label={t('common.close')} size="sm" className="-mt-1 -mr-1" />} />
          </div>
          {children}
          {footer ? <div className="flex flex-wrap justify-end gap-2 pt-1">{footer}</div> : null}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
