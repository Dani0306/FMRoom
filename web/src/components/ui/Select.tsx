import { Select as BaseSelect } from '@base-ui/react/select'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { useField } from './field-context.ts'
import { Icon } from './Icon.tsx'
import { fieldBase } from './Input.tsx'
import { floatingSurface, listItem, popMotion } from './overlay.ts'

export type SelectOption = { value: string; label: string }

type SelectProps = {
  options: SelectOption[]
  value?: string | null
  defaultValue?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
}

/** Pick one of a few known options. Put it inside a Field for its label. */
export function Select({ options, value, defaultValue, onValueChange, placeholder, disabled }: SelectProps) {
  const t = useT()
  const field = useField()
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange ? (next) => next !== null && onValueChange(String(next)) : undefined}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        id={field.id}
        aria-describedby={field.describedBy}
        className={cx(fieldBase, 'inline-flex h-(--control-height) items-center justify-between gap-2 text-left data-popup-open:border-action')}
      >
        <BaseSelect.Value placeholder={placeholder ?? t('common.selectPlaceholder')} className="truncate data-placeholder:text-muted" />
        <BaseSelect.Icon className="text-muted">
          <Icon icon={ChevronsUpDown} size="sm" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={4} alignItemWithTrigger={false} className="outline-none">
          <BaseSelect.Popup className={cx('min-w-(--anchor-width) p-1', floatingSurface, popMotion)}>
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item key={option.value} value={option.value} className={listItem}>
                  <BaseSelect.ItemText className="flex-1">{option.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator className="text-action">
                    <Icon icon={Check} size="sm" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}
