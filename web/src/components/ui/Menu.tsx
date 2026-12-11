import { Menu as BaseMenu } from '@base-ui/react/menu'
import { Check, type LucideIcon } from 'lucide-react'
import type { ReactElement } from 'react'
import { cx } from '@/lib/cx.ts'
import { Icon } from './Icon.tsx'
import { floatingSurface, listItem, popMotion } from './overlay.ts'

export type MenuItem =
  | {
      label: string
      /** A second, quieter line under the label (037: what "calidad original" means). */
      hint?: string
      icon?: LucideIcon
      onSelect: () => void
      tone?: 'danger'
      disabled?: boolean
    }
  | 'separator'

/** One choice among a few, the current one checked (a conversation's notification level, O3). */
export type MenuChoices = {
  /** Names the group: read before the choices and shown above them. */
  label: string
  value: string
  options: { value: string; label: string; icon?: LucideIcon }[]
  onChange: (value: string) => void
}

type MenuProps = {
  /** The control that opens it, usually an IconButton. Leave it out to open the menu from code. */
  trigger?: ReactElement
  items?: MenuItem[]
  /** A group of choices, drawn before any items. */
  choices?: MenuChoices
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
 * trigger (a conversation's message actions, M4). A group of choices checks the current one with
 * a mark and `aria-checked`, never color alone; choosing one closes the menu.
 */
export function Menu({ trigger, items = [], choices, align = 'end', open, onOpenChange, anchor, finalFocus }: MenuProps) {
  return (
    <BaseMenu.Root open={open} onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}>
      {trigger ? <BaseMenu.Trigger render={trigger} /> : null}
      <BaseMenu.Portal>
        <BaseMenu.Positioner sideOffset={6} collisionPadding={8} align={align} anchor={anchor} className="outline-none">
          <BaseMenu.Popup finalFocus={finalFocus} className={cx('max-w-(--menu-max-width) min-w-(--menu-min-width) p-1', floatingSurface, popMotion)}>
            {choices ? (
              <BaseMenu.RadioGroup value={choices.value} onValueChange={(value: string) => choices.onChange(value)}>
                <BaseMenu.GroupLabel className="px-3 pt-2 pb-1 text-small text-muted">{choices.label}</BaseMenu.GroupLabel>
                {choices.options.map((option) => (
                  <BaseMenu.RadioItem key={option.value} value={option.value} closeOnClick className={listItem}>
                    {option.icon ? <Icon icon={option.icon} /> : null}
                    <span className="flex-1">{option.label}</span>
                    <BaseMenu.RadioItemIndicator className="flex">
                      <Icon icon={Check} />
                    </BaseMenu.RadioItemIndicator>
                  </BaseMenu.RadioItem>
                ))}
              </BaseMenu.RadioGroup>
            ) : null}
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
                  {item.icon ? <Icon icon={item.icon} className={item.hint ? 'self-start mt-0.5' : undefined} /> : null}
                  {item.hint ? (
                    <span className="flex min-w-0 flex-col">
                      <span>{item.label}</span>
                      <span className="text-caption text-muted">{item.hint}</span>
                    </span>
                  ) : (
                    item.label
                  )}
                </BaseMenu.Item>
              ),
            )}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}
