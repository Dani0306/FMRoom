import { cx } from '@/lib/cx.ts'

type VinylProps = {
  /** md is 48 px, lg is 96 px. Never smaller: below 32 px the record vanishes on dark grounds. */
  size?: 'md' | 'lg'
  /** Turns at 33⅓ rpm while something loads; still otherwise. Stops under reduced motion. */
  spinning?: boolean
  /** Read to screen readers while spinning, such as "Cargando…". Without it, decorative. */
  label?: string
  className?: string
}

/** FMR's vinyl record: the sign-in page's logo, and the app's loading sign. */
export function Vinyl({ size = 'lg', spinning = false, label, className }: VinylProps) {
  const px = size === 'lg' ? 96 : 48
  return (
    <span role={label ? 'status' : undefined} className={cx('inline-flex shrink-0', className)}>
      <img
        src="/brand/vinyl-192.webp"
        alt=""
        width={px}
        height={px}
        draggable={false}
        data-spinning={spinning || undefined}
        className={cx('select-none', size === 'lg' ? 'size-(--vinyl-lg)' : 'size-(--vinyl-md)', spinning && 'animate-record')}
      />
      {label && spinning ? <span className="sr-only">{label}</span> : null}
    </span>
  )
}
