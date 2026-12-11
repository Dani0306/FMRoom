import { cx } from '@/lib/cx.ts'
import { avatarHue } from '@/lib/avatar-hue.ts'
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
  /** Picks the person's color (their id, 035); the name when absent. */
  colorKey?: string | null
  size?: AvatarSize
  /** The name is printed right beside it: the picture adds nothing for a screen reader. */
  decorative?: boolean
  className?: string
}

/** A face, or initials on the person's own color. Its space is fixed, so nothing moves when the picture loads. */
export function Avatar({ name, src, colorKey, size = 'md', decorative = false, className }: AvatarProps) {
  return (
    <span
      data-avatar={avatarHue(colorKey || name)}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--avatar-bg) font-semibold text-(--avatar-ink) select-none',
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
