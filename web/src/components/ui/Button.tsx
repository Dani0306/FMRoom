import type { LucideIcon } from 'lucide-react'
import { LoaderCircle } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx.ts'
import { base, buttonSizes, buttonVariants, type ButtonSize, type ButtonVariant } from './button-styles.ts'
import { Icon } from './Icon.tsx'

export type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner, keeps the label, and blocks presses until done. */
  loading?: boolean
  icon?: LucideIcon
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(base, buttonSizes[size], buttonVariants[variant], className)}
      {...props}
    >
      {loading ? (
        <Icon icon={LoaderCircle} size="sm" className="animate-spin" />
      ) : icon ? (
        <Icon icon={icon} size="sm" />
      ) : null}
      {children}
    </button>
  )
}
