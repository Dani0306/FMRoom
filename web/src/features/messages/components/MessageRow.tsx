import { AlertCircle, Ellipsis } from 'lucide-react'
import { memo } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { hasActions } from '../actions.ts'
import type { Message } from '../api.ts'
import { linkify } from '../linkify.ts'
import type { SendState } from '../thread.ts'

export type Author = { name: string; avatarUrl: string | null; former: boolean }

type MessageRowProps = {
  message: Message & { state?: SendState }
  /** The first of a run by one author: their picture, name and the time. */
  startsRun: boolean
  author: Author
  time: string
  onRetry: (id: string) => void
  onDiscard: (id: string) => void
  /** Pressing the author's name opens their card; absent on my own messages. */
  onOpenPerson?: (personId: string, trigger: HTMLElement) => void
  /** Its "…" opens the message's actions (M4). One callback for every row. */
  onActions?: (messageId: string, trigger: HTMLElement) => void
}

/** One message. Memoized by its props: a new message re-renders one row, not the list (budget 9). */
export const MessageRow = memo(function MessageRow({ message, startsRun, author, time, onRetry, onDiscard, onOpenPerson, onActions }: MessageRowProps) {
  const t = useT()
  const deleted = message.deleted_at !== null
  const authorId = message.author_id
  return (
    <li
      data-message-id={message.id}
      className={cx('group no-callout relative flex gap-3 px-4', startsRun ? 'pt-3' : 'pt-0.5', message.state === 'sending' && 'opacity-60')}
    >
      {onActions && hasActions(message) ? (
        // A mouse sees it on hover, a keyboard on focus; a phone uses a long press instead.
        <IconButton
          icon={Ellipsis}
          label={t('messages.actions')}
          variant="secondary"
          size="sm"
          className="absolute top-0 right-3 opacity-0 transition-opacity duration-(--duration-fast) group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
          onClick={(event) => onActions(message.id, event.currentTarget)}
        />
      ) : null}
      <div className="w-(--avatar-sm) shrink-0">{startsRun ? <Avatar name={author.name} src={author.avatarUrl} size="sm" decorative /> : null}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        {startsRun ? (
          <p className="flex flex-wrap items-baseline gap-x-2 text-small">
            {onOpenPerson && authorId ? (
              <button
                type="button"
                className="rounded-control font-semibold text-text hover:underline"
                onClick={(event) => onOpenPerson(authorId, event.currentTarget)}
              >
                {author.name}
              </button>
            ) : (
              <span className="font-semibold text-text">{author.name}</span>
            )}
            {author.former ? <Badge>{t('messages.former')}</Badge> : null}
            <span className="text-caption text-muted tabular-nums">{time}</span>
          </p>
        ) : null}
        {deleted ? (
          <p className="text-body text-muted italic">{t('messages.deleted')}</p>
        ) : (
          <p className="text-body whitespace-pre-wrap wrap-anywhere">
            {linkify(message.body).map((part, index) =>
              part.kind === 'link' ? (
                <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
                  {part.text}
                </a>
              ) : (
                part.text
              ),
            )}
            {message.edited_at ? <span className="ml-1 text-caption text-muted">({t('messages.edited')})</span> : null}
          </p>
        )}
        {message.state === 'sending' ? <span className="sr-only">{t('messages.sending')}</span> : null}
        {message.state === 'failed' ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="flex items-center gap-1 text-small text-danger">
              <Icon icon={AlertCircle} size="sm" />
              {t('messages.failed')}
            </span>
            <Button size="sm" variant="secondary" onClick={() => onRetry(message.id)}>
              {t('messages.retry')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onDiscard(message.id)}>
              {t('messages.discard')}
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  )
})
