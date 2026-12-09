import { Menu as BaseMenu } from '@base-ui/react/menu'
import type { LucideIcon } from 'lucide-react'
import type { ReactElement } from 'react'
import { cx } from '@/lib/cx.ts'
import { Icon } from './Icon.tsx'
import { floatingSurface, listItem, popMotion } from './overlay.ts'

export type MenuItem =
  | { label: string; icon?: LucideIcon; onSelect: () => void; tone?: 'danger'; disabled?: boolean }
  | 'separator'

type MenuProps = {
  /** The control that opens it, usually an IconButton. Leave it out to open the menu from code. */
  trigger?: ReactElement
  items: MenuItem[]
  align?: 'start' | 'center' | 'end'
  /** Opened from code: whether it is open now. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Opened from code: what it is placed against (the control pressed, or a message row). */
  anchor?: Element | null
  /** Where focus goes on closing: an element, `false` to leave it (the caller moves it), or a
   *  function asked at that moment. */
  finalFocus?: BaseMenu.Popup.Props['finalFocus']
}

/**
 * A list of actions. Destructive ones are cherry and carry their own word, never color alone.
 * One menu can serve many places: give it `open`, `onOpenChange` and an `anchor` instead of a
 * trigger (a conversation's message actions, M4).
 */
export function Menu({ trigger, items, align = 'end', open, onOpenChange, anchor, finalFocus }: MenuProps) {
  return (
    <BaseMenu.Root open={open} onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}>
      {trigger ? <BaseMenu.Trigger render={trigger} /> : null}
      <BaseMenu.Portal>
        <BaseMenu.Positioner sideOffset={6} align={align} anchor={anchor} className="outline-none">
          <BaseMenu.Popup finalFocus={finalFocus} className={cx('min-w-(--menu-min-width) p-1', floatingSurface, popMotion)}>
            {items.map((item, index) =>
              item === 'separator' ? (
                <BaseMenu.Separator key={`separator-${index}`} className="mx-2 my-1 h-px bg-divider" />
              ) : (
                <BaseMenu.Item
                  key={item.label}
                  disabled={item.disabled}
                  onClick={item.onSelect}
                  className={cx(listItem, item.tone === 'danger' && 'text-danger')}
                >
                  {item.icon ? <Icon icon={item.icon} /> : null}
                  {item.label}
                </BaseMenu.Item>
              ),
            )}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}
