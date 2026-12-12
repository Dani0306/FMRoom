import type { LucideIcon } from 'lucide-react'
import { memo } from 'react'
import { Icon } from '@/components/ui/Icon.tsx'

type NoticeProps = {
  /** The sentence, already in the reader's language: who did what. */
  text: string
  time: string
  /** What kind of change it records (a list for tasks, a person for membership). */
  icon: LucideIcon
}

/**
 * A notice (O7's tasks, C6's membership): one quiet line in the conversation, written by the
 * database. Centred, muted, its height its text's alone (budget 7); no actions, no long press.
 */
export const Notice = memo(function Notice({ text, time, icon }: NoticeProps) {
  return (
    <li className="flex justify-center px-4 pt-2 pb-1">
      <p className="flex max-w-full min-w-0 items-start gap-1.5 text-small text-muted">
        <Icon icon={icon} size="sm" className="mt-0.5" />
        <span className="min-w-0 wrap-anywhere">
          {text}
          <span className="ms-1.5 text-caption tabular-nums">{time}</span>
        </span>
      </p>
    </li>
  )
})
