import { ListChecks } from 'lucide-react'
import { memo } from 'react'
import { Icon } from '@/components/ui/Icon.tsx'

type TaskNoticeProps = {
  /** The sentence, already in the reader's language: who did what to which task. */
  text: string
  time: string
}

/**
 * A task notice (O7): one quiet line in the conversation, written by the database when someone
 * changed a task. Centred, muted, its height its text's alone (budget 7); no actions, no long press.
 */
export const TaskNotice = memo(function TaskNotice({ text, time }: TaskNoticeProps) {
  return (
    <li className="flex justify-center px-4 pt-2 pb-1">
      <p className="flex max-w-full min-w-0 items-start gap-1.5 text-small text-muted">
        <Icon icon={ListChecks} size="sm" className="mt-0.5" />
        <span className="min-w-0 wrap-anywhere">
          {text}
          <span className="ms-1.5 text-caption tabular-nums">{time}</span>
        </span>
      </p>
    </li>
  )
})
