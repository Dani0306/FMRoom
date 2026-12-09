import type { ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'

// No purple: purple acts, and a badge never acts. Unread counts are neutral, mentions ember.
export type BadgeTone = 'neutral' | 'attention' | 'danger'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-pressed text-text',
  // Ember is a fill with black text on it: ember as text on white is only 3.1:1.
  attention: 'bg-attention text-on-attention',
  danger: 'bg-danger text-on-danger',
}

type BadgeProps = {
  tone?: BadgeTone
  className?: string
} & (
  | { kind?: 'label'; children: ReactNode }
  /** A number, such as unread messages. Shows 99+ above 99. */
  | { kind: 'count'; count: number; label: string }
  /** A dot alone needs a label: color is never the only signal. */
  | { kind: 'dot'; label: string }
)

export function Badge(props: BadgeProps) {
  const { tone = 'neutral', className } = props
  if (props.kind === 'dot') {
    return (
      <span className={cx('inline-block size-2 shrink-0 rounded-full', tones[tone], className)}>
        <span className="sr-only">{props.label}</span>
      </span>
    )
  }
  if (props.kind === 'count') {
    return (
      <span
        className={cx(
          'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-caption font-semibold tabular-nums',
          tones[tone],
          className,
        )}
      >
        <span aria-hidden="true">{props.count > 99 ? '99+' : props.count}</span>
        <span className="sr-only">{props.label}</span>
      </span>
    )
  }
  return (
    <span
      className={cx(
        'inline-flex h-5 shrink-0 items-center rounded-control px-1.5 text-caption font-semibold',
        tones[tone],
        className,
      )}
    >
      {props.children}
    </span>
  )
}
