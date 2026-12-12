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
import type { Attachment, Message, Reaction } from '../api.ts'
import { Reactions } from './Reactions.tsx'
import { linkify } from '../linkify.ts'
import { splitMentions } from '../mentions.ts'
import { Mention } from '@/components/ui/Mention.tsx'
import { MessageFiles } from './MessageFiles.tsx'
import type { SendState } from '../thread.ts'

/** `areas`: their areas as one line (036), empty when none. */
export type Author = { name: string; avatarUrl: string | null; former: boolean; areas: string }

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
  /** Who wrote the message this one answers (M5), from the same directory map as `author`. */
  quoteAuthor?: Author
  /** Pressing the quote goes to the original. One callback for every row. */
  onOpenQuote?: (messageId: string) => void
  /** Just reached from a quote: marked for a moment. */
  highlighted?: boolean
  /** Its pictures' small copies' addresses (M6); only given to a message with files. */
  fileUrls?: Record<string, string>
  /** A picture or file was pressed: the viewer, or a download. One callback for every row. */
  onOpenFile?: (messageId: string, file: Attachment, trigger: HTMLElement) => void
  /** Signs a file's address on demand (a voice note being played, M7). Stable. */
  signFile?: (path: string) => Promise<string>
  /** Who `@username` is to the reader when this message mentions them ('self' or 'other'); else null. Stable. */
  mentionKind?: (username: string, mentions: string[]) => 'self' | 'other' | null
  /** Me, for my own reactions (M9). */
  myId?: string | null
  /** Who reacted, as one line. Stable. */
  peopleOf?: (ids: string[]) => string
  /** Pressing a reaction chip (M9); absent where I may not write. Stable. */
  onReact?: (message: Message, emoji: Reaction['emoji']) => void
}

const NO_URLS: Record<string, string> = {}
const noAddress = () => Promise.reject(new Error('no address'))
const noPeople = () => ''

/** One message. Memoized by its props: a new message re-renders one row, not the list (budget 9). */
export const MessageRow = memo(function MessageRow({
  message,
  startsRun,
  author,
  time,
  onRetry,
  onDiscard,
  onOpenPerson,
  onActions,
  quoteAuthor,
  onOpenQuote,
  highlighted = false,
  fileUrls,
  onOpenFile,
  signFile = noAddress,
  mentionKind,
  myId = null,
  peopleOf = noPeople,
  onReact,
}: MessageRowProps) {
  const t = useT()
  const deleted = message.deleted_at !== null
  const authorId = message.author_id
  const quote = message.reply_to ?? null
  return (
    // Focusable from code only (a quote's press lands here), never in the tab order.
    <li
      data-message-id={message.id}
      tabIndex={-1}
      className={cx('group no-callout relative isolate flex gap-3 px-4', startsRun ? 'pt-3' : 'pt-0.5', message.state === 'sending' && 'opacity-60')}
    >
      {/* The mark of a message reached from a quote: fades with opacity only, none under reduced motion. */}
      <span
        aria-hidden="true"
        className={cx(
          'pointer-events-none absolute inset-0 -z-10 bg-surface-selected transition-opacity duration-(--duration) motion-reduce:transition-none',
          // Also while a long press is held long enough to open the actions on release.
          highlighted ? 'opacity-100' : 'opacity-0 group-data-pressed:opacity-100',
        )}
      />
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
      <div className="w-(--avatar-sm) shrink-0">{startsRun ? <Avatar name={author.name} src={author.avatarUrl} colorKey={authorId} size="sm" decorative /> : null}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        {startsRun ? (
          <p className="flex flex-wrap items-baseline gap-x-2 text-small">
            {onOpenPerson && authorId ? (
              <button
                type="button"
                className="min-w-0 rounded-control text-start font-bold text-text hover:underline"
                onClick={(event) => onOpenPerson(authorId, event.currentTarget)}
              >
                {author.name}
              </button>
            ) : (
              <span className="font-bold text-text">{author.name}</span>
            )}
            {author.former ? <Badge>{t('messages.former')}</Badge> : null}
            <span className="text-caption text-muted tabular-nums">{time}</span>
            {/* After the time, taking what is left of the line and cut there: never pushes the time away. */}
            {author.areas ? <span className="min-w-16 flex-1 basis-0 truncate text-caption text-muted">{author.areas}</span> : null}
          </p>
        ) : null}
        {quote && !deleted ? (
          quote.deleted ? (
            <p className="mt-0.5 mb-1 border-s-2 border-border ps-2 text-small text-muted italic">{t('messages.quoteDeleted')}</p>
          ) : (
            <button
              type="button"
              onClick={() => onOpenQuote?.(quote.id)}
              className="mt-0.5 mb-1 flex max-w-full min-w-0 flex-col items-start self-start rounded-e-control border-s-2 border-border bg-surface-soft py-1 ps-2 pe-3 text-left text-small hover:bg-surface-hover"
            >
              <span className="sr-only">{t('messages.goToQuote', { name: quoteAuthor?.name ?? '' })}: </span>
              <span aria-hidden="true" className="font-semibold text-text">
                {quoteAuthor?.name}
              </span>
              <span className="line-clamp-2 text-muted wrap-anywhere">{quote.body}</span>
            </button>
          )
        ) : null}
        {deleted ? (
          <p className="text-body text-muted italic">{t('messages.deleted')}</p>
        ) : message.body === '' ? null : (
          <p className="text-body text-message whitespace-pre-wrap wrap-anywhere">
            {linkify(message.body).map((part, index) =>
              part.kind === 'link' ? (
                <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
                  {part.text}
                </a>
              ) : (
                // A chip only for someone the message really mentions (the database's word, O2).
                splitMentions(part.text, (username) => mentionKind?.(username, message.mentions ?? []) ?? null).map((piece, at) =>
                  piece.kind === 'mention' ? <Mention key={`${index}-${at}`} username={piece.username} self={piece.self} /> : piece.text,
                )
              ),
            )}
            {message.edited_at ? <span className="ml-1 text-caption text-muted">({t('messages.edited')})</span> : null}
          </p>
        )}
        {!deleted && message.attachments?.length ? (
          <MessageFiles
            files={message.attachments}
            urls={fileUrls ?? NO_URLS}
            onOpen={(file, trigger) => onOpenFile?.(message.id, file, trigger)}
            signFile={signFile}
          />
        ) : null}
        {!deleted && message.reactions?.length ? (
          <Reactions reactions={message.reactions} myId={myId} peopleOf={peopleOf} onToggle={onReact ? (emoji) => onReact(message, emoji) : undefined} />
        ) : null}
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
