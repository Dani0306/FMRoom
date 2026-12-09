import type { LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx.ts'
import { buttonVariants, type ButtonVariant } from './button-styles.ts'
import { Icon } from './Icon.tsx'

type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: LucideIcon
  /** Required: a button with only an icon must still say what it does. */
  label: string
  variant?: ButtonVariant
  size?: 'md' | 'sm'
}

const sizes = {
  md: 'size-(--control-height)',
  sm: "size-(--control-height-sm) before:absolute before:-inset-1 before:content-['']",
}

export function IconButton({
  icon,
  label,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center rounded-control transition-colors duration-(--duration-fast) ease-out',
        'disabled:cursor-not-allowed disabled:opacity-45',
        sizes[size],
        buttonVariants[variant],
        className,
      )}
      {...props}
    >
      <Icon icon={icon} size={size === 'sm' ? 'sm' : 'md'} />
    </button>
  )
}
