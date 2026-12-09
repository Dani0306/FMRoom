import { useId, type ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'
import { FieldContext } from './field-context.ts'

type FieldProps = {
  label: string
  /** A short line under the label: what to type, or a limit. */
  hint?: string
  /** Replaces the hint and marks the input invalid. Says the problem and the way out. */
  error?: string
  children: ReactNode
  className?: string
}

/** A label, the control, and a hint or an error, wired together for screen readers. */
export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId()
  const messageId = `${id}-message`
  const message = error ?? hint
  return (
    <FieldContext.Provider value={{ id, describedBy: message ? messageId : undefined, invalid: Boolean(error) }}>
      <div className={cx('flex flex-col gap-1.5', className)}>
        <label htmlFor={id} className="text-small font-medium text-text">
          {label}
        </label>
        {children}
        {message ? (
          <p id={messageId} className={cx('text-small', error ? 'text-danger' : 'text-muted')}>
            {message}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  )
}
