import { cx } from '@/lib/cx.ts'

/** A placeholder shaped like what replaces it. Only for a first load: cached content never waits. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-control bg-skeleton', className)} />
}
