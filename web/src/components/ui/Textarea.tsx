import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx.ts'
import { useField } from './field-context.ts'
import { fieldBase } from './Input.tsx'

export function Textarea({ className, id, rows = 3, ...props }: ComponentProps<'textarea'>) {
  const field = useField()
  return (
    <textarea
      id={id ?? field.id}
      rows={rows}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      className={cx(fieldBase, 'min-h-(--control-height) resize-y py-2.5', className)}
      {...props}
    />
  )
}
