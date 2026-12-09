import { Switch as BaseSwitch } from '@base-ui/react/switch'

type SwitchProps = {
  label: string
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
}

/** On or off, taking effect at once (a setting). For a choice confirmed later, use a Checkbox. */
export function Switch({ label, checked, defaultChecked, onCheckedChange, disabled }: SwitchProps) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center justify-between gap-4 text-body has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45">
      {label}
      <BaseSwitch.Root
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange ? (next) => onCheckedChange(next) : undefined}
        disabled={disabled}
        className={
          'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-border bg-surface-pressed p-0.5 ' +
          'transition-colors duration-(--duration-fast) data-checked:border-action data-checked:bg-action'
        }
      >
        <BaseSwitch.Thumb
          className={
            'size-4.5 rounded-full bg-muted shadow-overlay transition-transform duration-(--duration-fast) ease-out ' +
            'data-checked:translate-x-4 data-checked:bg-on-action'
          }
        />
      </BaseSwitch.Root>
    </label>
  )
}
