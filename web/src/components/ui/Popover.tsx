import { Popover as BasePopover } from '@base-ui/react/popover'
import type { ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'
import { floatingSurface, popMotion } from './overlay.ts'

type PopoverProps = {
  trigger: ReactElement
  title?: string
  children: ReactNode
  align?: 'start' | 'center' | 'end'
}

/** Small content anchored to a control: a picker, a short detail. Not for actions (use Menu). */
export function Popover({ trigger, title, children, align = 'center' }: PopoverProps) {
  return (
    <BasePopover.Root>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner sideOffset={6} align={align} className="outline-none">
          <BasePopover.Popup className={cx('max-w-(--dialog-width) p-4', floatingSurface, popMotion)}>
            {title ? <BasePopover.Title className="mb-2 text-body font-semibold">{title}</BasePopover.Title> : null}
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}
