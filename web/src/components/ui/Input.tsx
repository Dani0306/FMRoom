import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx.ts'
import { useField } from './field-context.ts'

// 16 px text: an iPhone zooms into any field with smaller text.
export const fieldBase =
  'w-full rounded-control border border-border bg-surface px-3 text-body text-text placeholder:text-muted ' +
  'transition-colors duration-(--duration-fast) ease-out ' +
  'focus-visible:border-action disabled:cursor-not-allowed disabled:opacity-45 ' +
  'aria-invalid:border-danger'

export function Input({ className, id, ...props }: ComponentProps<'input'>) {
  const field = useField()
  return (
    <input
      id={id ?? field.id}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      className={cx(fieldBase, 'h-(--control-height)', className)}
      {...props}
    />
  )
}
