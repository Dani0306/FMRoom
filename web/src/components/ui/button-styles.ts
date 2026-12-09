// Button classes, shared by Button and IconButton.
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'sm'

export const base =
  'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none ' +
  'transition-colors duration-(--duration-fast) ease-out ' +
  // A loading button is busy, not unavailable: it keeps full strength.
  'disabled:cursor-not-allowed disabled:not-aria-busy:opacity-45 aria-busy:cursor-progress'

export const buttonSizes: Record<ButtonSize, string> = {
  md: 'h-(--control-height) px-4 text-body',
  // Drawn at 36 px; the invisible ::before keeps the touch target at 44 px.
  sm: "h-(--control-height-sm) px-3 text-small before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",
}

export const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-action text-on-action hover:enabled:bg-action-hover active:enabled:bg-action-pressed',
  secondary:
    'border border-border bg-surface text-text hover:enabled:bg-surface-hover active:enabled:bg-surface-pressed',
  ghost: 'bg-transparent text-text hover:enabled:bg-surface-hover active:enabled:bg-surface-pressed',
  danger: 'bg-danger text-on-danger hover:enabled:bg-danger-hover',
}
