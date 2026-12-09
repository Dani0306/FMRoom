import type { ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'

/** One line and at most one action. No illustration. */
export function EmptyState({ message, action, className }: { message: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col items-center gap-3 px-4 py-8 text-center', className)}>
      <p className="text-body text-muted">{message}</p>
      {action}
    </div>
  )
}
