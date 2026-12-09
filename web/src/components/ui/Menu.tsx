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
  /** The control that opens it, usually an IconButton. */
  trigger: ReactElement
  items: MenuItem[]
  align?: 'start' | 'center' | 'end'
}

/** A list of actions. Destructive ones are cherry and carry their own word, never color alone. */
export function Menu({ trigger, items, align = 'end' }: MenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner sideOffset={6} align={align} className="outline-none">
          <BaseMenu.Popup className={cx('min-w-(--menu-min-width) p-1', floatingSurface, popMotion)}>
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
