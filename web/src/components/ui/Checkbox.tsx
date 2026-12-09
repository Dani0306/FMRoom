import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Check } from 'lucide-react'
import { Icon } from './Icon.tsx'

type CheckboxProps = {
  label: string
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
}

export function Checkbox({ label, checked, defaultChecked, onCheckedChange, disabled }: CheckboxProps) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-body has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45">
      <BaseCheckbox.Root
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange ? (next) => onCheckedChange(next) : undefined}
        disabled={disabled}
        className={
          'inline-flex size-5 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-on-action ' +
          'transition-colors duration-(--duration-fast) data-checked:border-action data-checked:bg-action'
        }
      >
        <BaseCheckbox.Indicator className="flex data-unchecked:hidden">
          <Icon icon={Check} size="sm" />
        </BaseCheckbox.Indicator>
      </BaseCheckbox.Root>
      {label}
    </label>
  )
}
