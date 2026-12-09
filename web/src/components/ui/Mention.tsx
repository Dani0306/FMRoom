import { cx } from '@/lib/cx.ts'

/**
 * An @mention inside a message. Anyone's mention is a quiet purple tint (a person you can
 * open); your own is ember, because it asks for you.
 */
export function Mention({ username, self = false }: { username: string; self?: boolean }) {
  return (
    <span
      className={cx(
        'rounded-control px-1 font-medium whitespace-nowrap',
        self ? 'bg-attention text-on-attention' : 'bg-surface-selected text-action',
      )}
    >
      @{username}
    </span>
  )
}
