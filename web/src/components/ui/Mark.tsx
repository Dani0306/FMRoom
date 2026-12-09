import { cx } from '@/lib/cx.ts'

/** FMR's monogram on its forge-black tile, and the name FMRoom. The tile is decorative; the name is read. */
export function Mark({ size = 'md', className }: { size?: 'sm' | 'md'; className?: string }) {
  const px = size === 'sm' ? 24 : 32
  return (
    <span className={cx('inline-flex items-center gap-2 font-semibold tracking-tight', size === 'sm' ? 'text-body' : 'text-title', className)}>
      <img src="/brand/mark-96.webp" alt="" width={px} height={px} className="shrink-0 rounded-control" />
      FMRoom
    </span>
  )
}
