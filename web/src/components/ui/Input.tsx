import type { LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx.ts'
import { useField } from './field-context.ts'
import { Icon } from './Icon.tsx'

// 16 px text: an iPhone zooms into any field with smaller text.
export const fieldBase =
  'w-full rounded-control border border-border bg-surface px-3 text-body text-text placeholder:text-muted ' +
  'transition-colors duration-(--duration-fast) ease-out ' +
  'focus-visible:border-action disabled:cursor-not-allowed disabled:opacity-45 ' +
  'aria-invalid:border-danger'

type InputProps = ComponentProps<'input'> & {
  /** A leading icon inside the field, such as a person for an email. Decorative. */
  icon?: LucideIcon
}

export function Input({ className, id, icon, ...props }: InputProps) {
  const field = useField()
  const input = (
    <input
      id={id ?? field.id}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      className={cx(fieldBase, 'h-(--control-height)', icon && 'pl-10', className)}
      {...props}
    />
  )
  if (!icon) return input
  return (
    <span className="relative block">
      <Icon icon={icon} size="sm" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      {input}
    </span>
  )
}
