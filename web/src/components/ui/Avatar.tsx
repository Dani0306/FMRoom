import { cx } from '@/lib/cx.ts'
import { initials } from '@/lib/initials.ts'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg'

const sizes: Record<AvatarSize, string> = {
  xs: 'size-(--avatar-xs) text-caption',
  sm: 'size-(--avatar-sm) text-caption',
  md: 'size-(--avatar-md) text-small',
  lg: 'size-(--avatar-lg) text-title',
}

type AvatarProps = {
  name: string
  src?: string | null
  size?: AvatarSize
  /** The name is printed right beside it: the picture adds nothing for a screen reader. */
  decorative?: boolean
  className?: string
}

/** A face or initials. Its space is fixed, so nothing moves when the picture loads. */
export function Avatar({ name, src, size = 'md', decorative = false, className }: AvatarProps) {
  return (
    <span
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-pressed font-semibold text-text select-none',
        sizes[size],
        className,
      )}
    >
      {src ? (
        <img src={src} alt={decorative ? '' : name} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <>
          <span aria-hidden="true">{initials(name)}</span>
          {decorative ? null : <span className="sr-only">{name}</span>}
        </>
      )}
    </span>
  )
}
