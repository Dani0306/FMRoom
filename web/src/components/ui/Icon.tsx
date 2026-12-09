import type { LucideIcon } from 'lucide-react'
import { cx } from '@/lib/cx.ts'

export type IconSize = 'sm' | 'md' | 'lg'

const sizes: Record<IconSize, string> = {
  sm: 'size-(--icon-sm)',
  md: 'size-(--icon-md)',
  lg: 'size-(--icon-lg)',
}

type IconProps = {
  icon: LucideIcon
  size?: IconSize
  /** Only when the icon carries meaning on its own; otherwise it is hidden from screen readers. */
  label?: string
  className?: string
}

/** A lucide icon at a token size, in one stroke weight everywhere. */
export function Icon({ icon: Glyph, size = 'md', label, className }: IconProps) {
  return (
    <Glyph
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      strokeWidth={1.75}
      className={cx('shrink-0', sizes[size], className)}
    />
  )
}
