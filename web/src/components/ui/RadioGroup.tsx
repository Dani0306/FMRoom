import { Radio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { useId } from 'react'
import { cx } from '@/lib/cx.ts'

export type RadioOption = { value: string; label: string; lang?: string }

type RadioGroupProps = {
  /** Shown above the options and read as the group's name. */
  label: string
  options: RadioOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  orientation?: 'vertical' | 'horizontal'
}

/** One of a few options, all visible at once. */
export function RadioGroup({ label, options, value, defaultValue, onValueChange, orientation = 'vertical' }: RadioGroupProps) {
  const labelId = useId()
  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="text-small font-medium text-text">
        {label}
      </span>
      <BaseRadioGroup
        aria-labelledby={labelId}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange ? (next) => onValueChange(String(next)) : undefined}
        className={cx('flex', orientation === 'horizontal' ? 'flex-wrap gap-x-6' : 'flex-col')}
      >
        {options.map((option) => (
          <label key={option.value} lang={option.lang} className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-body">
            <Radio.Root
              value={option.value}
              className={
                'inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-surface ' +
                'transition-colors duration-(--duration-fast) data-checked:border-action'
              }
            >
              <Radio.Indicator className="size-2.5 rounded-full bg-action data-unchecked:hidden" />
            </Radio.Root>
            {option.label}
          </label>
        ))}
      </BaseRadioGroup>
    </div>
  )
}
