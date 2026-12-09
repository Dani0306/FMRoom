import { Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'
import { Icon } from './Icon.tsx'

type InlineAlertProps = {
  /** `danger` is announced at once (an error); `neutral` is read when reached. */
  tone?: 'danger' | 'neutral'
  children: ReactNode
  className?: string
}

/** A message about a whole form or area, not one field (that is Field's error). */
export function InlineAlert({ tone = 'danger', children, className }: InlineAlertProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-2 rounded-control px-3 py-2.5 text-small',
        tone === 'danger' ? 'bg-danger-soft text-text' : 'bg-surface-soft text-text',
        className,
      )}
    >
      <Icon icon={tone === 'danger' ? TriangleAlert : Info} size="sm" className={cx('mt-0.5', tone === 'danger' ? 'text-danger' : 'text-muted')} />
      <p>{children}</p>
    </div>
  )
}
