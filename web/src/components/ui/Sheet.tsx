import { Drawer } from '@base-ui/react/drawer'
import { X } from 'lucide-react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { useMediaQuery } from '@/lib/use-media-query.ts'
import { IconButton } from './IconButton.tsx'
import { backdrop } from './overlay.ts'

type SheetProps = {
  trigger?: ReactElement
  title: string
  description?: string
  children?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Where focus goes on opening. Default: the first focusable element. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Where focus goes on closing: an element, or `false` to leave it (the caller moves it). */
  finalFocus?: RefObject<HTMLElement | null> | boolean
}

/**
 * A panel over the conversation (members, tasks, settings). From the right on a wide screen,
 * from the bottom on a phone, where it can be swiped away.
 */
export function Sheet({ trigger, title, description, children, open, onOpenChange, initialFocus, finalFocus }: SheetProps) {
  const t = useT()
  const wide = useMediaQuery('(min-width: 48rem)')
  return (
    <Drawer.Root
      swipeDirection={wide ? 'right' : 'down'}
      open={open}
      onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
    >
      {trigger ? <Drawer.Trigger render={trigger} /> : null}
      <Drawer.Portal>
        <Drawer.Backdrop className={backdrop} />
        <Drawer.Viewport className={cx('fixed inset-x-0 top-0 flex h-(--app-height)', wide ? 'justify-end' : 'items-end')}>
          <Drawer.Popup
            initialFocus={initialFocus}
            finalFocus={finalFocus}
            className={cx(
              'flex w-full flex-col border-divider bg-surface-raised text-text shadow-overlay outline-none',
              'overscroll-contain transition-transform duration-(--duration) ease-out data-swiping:select-none',
              wide
                ? 'h-full max-w-(--sheet-width) border-l [transform:translateX(var(--drawer-swipe-movement-x))] data-starting-style:[transform:translateX(100%)] data-ending-style:[transform:translateX(100%)]'
                : 'max-h-(--sheet-max-height) rounded-t-overlay border-t safe-bottom [transform:translateY(var(--drawer-swipe-movement-y))] data-starting-style:[transform:translateY(100%)] data-ending-style:[transform:translateY(100%)]',
            )}
          >
            <Drawer.Content className="flex min-h-0 flex-1 flex-col">
              {wide ? null : <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />}
              <div className="flex items-start justify-between gap-4 border-b border-divider px-4 py-3">
                <div className="flex flex-col gap-0.5">
                  <Drawer.Title className="text-title font-semibold">{title}</Drawer.Title>
                  {description ? (
                    <Drawer.Description className="text-small text-muted">{description}</Drawer.Description>
                  ) : null}
                </div>
                <Drawer.Close render={<IconButton icon={X} label={t('common.close')} size="sm" />} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
