import { ArrowDown } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { dayLabel, formatDueDate, formatTime, memberNoticeKey, taskNoticeKey } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import { isMemberNotice, isTaskNotice, type Attachment, type MemberEvent, type Message, type Reaction } from '../api.ts'
import type { ListItem } from '../group.ts'
import { useLongPress } from '../use-long-press.ts'
import { MessageRow, type Author } from './MessageRow.tsx'
import { Notice } from './Notice.tsx'
import { DoorOpen, ListChecks, LogIn, UserMinus, UserPlus } from 'lucide-react'

/** A membership notice's icon (C6): a person in or out, a door in or out. */
const memberIcon: Record<MemberEvent['action'], typeof LogIn> = { joined: LogIn, added: UserPlus, removed: UserMinus, left: DoorOpen }

type MessageListProps = {
  /** Oldest first. */
  items: ListItem[]
  channelName: string
  /** Nothing cached yet: a skeleton shaped like messages (only ever on a first open). */
  loading: boolean
  myId: string | null
  authorOf: (id: string | null) => Author
  hasOlder: boolean
  loadingOlder: boolean
  onLoadOlder: () => void
  onRetry: (id: string) => void
  onDiscard: (id: string) => void
  /** Another person's name was pressed (M3: their card). Stable, so the rows stay memoized. */
  onOpenPerson?: (personId: string, trigger: HTMLElement) => void
  /** A message's "…" or a long press on it: its actions (M4). Stable, so the rows stay memoized. */
  onActions?: (messageId: string, trigger: HTMLElement) => void
  /** A quote was pressed (M5): the page loads the original if needed, then sets `goTo`. */
  onOpenQuote?: (messageId: string) => void
  /** A message to go to once it is in the list: scrolled to the middle, focused, marked. */
  goTo?: { id: string; nonce: number } | null
  /** Signed addresses of the pictures shown (M6). */
  fileUrls?: Record<string, string>
  /** The newest message has been on screen with the tab visible (O1): the page marks it read. */
  onSeenNewest?: (message: Message) => void
  mentionKind?: (username: string, mentions: string[]) => 'self' | 'other' | null
  /** Who reacted, as one line (M9). Stable. */
  peopleOf?: (ids: string[]) => string
  /** Pressing a reaction chip (M9); absent where I may not write. Stable. */
  onReact?: (message: Message, emoji: Reaction['emoji']) => void
  onOpenFile?: (messageId: string, file: Attachment, trigger: HTMLElement) => void
  signFile?: (path: string) => Promise<string>
}

/** How long a message reached from a quote stays marked. */
export const MARK_MS = 1500

const NEAR_BOTTOM_PX = 48

/**
 * The conversation, newest at the bottom. Older pages load at the top without moving what is
 * being read; a new message keeps the view at the bottom only if it was there.
 */
export function MessageList({
  items,
  channelName,
  loading,
  myId,
  authorOf,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onRetry,
  onDiscard,
  onOpenPerson,
  onActions,
  onOpenQuote,
  goTo = null,
  fileUrls,
  onOpenFile,
  signFile,
  onSeenNewest,
  mentionKind,
  peopleOf,
  onReact,
}: MessageListProps) {
  const t = useT()
  const locale = useLocale()
  const scroller = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const previous = useRef<{ first: string | null; last: string | null; height: number } | null>(null)
  const [unseen, setUnseen] = useState(0)
  // "Today" for the day separators, taken once: a list open across midnight renders on the next visit.
  const [now] = useState(() => new Date())
  // A long press anywhere on a message opens its actions, placed against the row.
  const longPress = useLongPress((row) => {
    const id = row.dataset.messageId
    if (id && onActions) onActions(id, row)
  })

  // Messages and task notices (O7): both are rows of the conversation, for where it starts and ends.
  const messages = items.filter((item) => item.kind === 'message' || item.kind === 'notice')
  const first = messages[0]?.key ?? null
  const lastItem = messages.at(-1)
  const last = lastItem?.key ?? null
  const lastIsMine = (lastItem?.kind === 'message' || lastItem?.kind === 'notice') && lastItem.message.author_id === myId

  // Before paint: keep the view where it should be (budget 7).
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const before = previous.current
    if (!before || before.last === null) {
      // First paint of this conversation: the newest messages.
      element.scrollTop = element.scrollHeight
    } else if (first !== before.first && last === before.last) {
      // Older messages came in above: move by what was added, so nothing moves on screen.
      element.scrollTop += element.scrollHeight - before.height
    } else if (last !== before.last) {
      if (atBottom.current || lastIsMine) element.scrollTop = element.scrollHeight
      else setUnseen((count) => count + 1)
    }
    previous.current = { first, last, height: element.scrollHeight }
  }, [first, last, lastIsMine])

  // The list gets shorter (the composer grows, or shows "Editando mensaje"): if it was at the
  // bottom it stays there, corrected before paint, so the newest message is never hidden.
  useEffect(() => {
    const element = scroller.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (atBottom.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Read (O1): the newest message stored (not one of mine on its way) is on screen when the view is
  // at the bottom; the page is told while the tab is visible, on arrival, on scrolling down to it,
  // and on coming back to the tab.
  const newest = [...messages].reverse().find((item) => item.kind === 'notice' || (item.kind === 'message' && !item.message.state))
  const newestMessage = newest?.kind === 'message' || newest?.kind === 'notice' ? newest.message : null
  const seen = useRef<(() => void) | null>(null)
  useEffect(() => {
    seen.current = () => {
      if (newestMessage && atBottom.current && document.visibilityState === 'visible') onSeenNewest?.(newestMessage)
    }
    seen.current()
  }, [newestMessage, onSeenNewest])
  useEffect(() => {
    const visible = () => seen.current?.()
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [])

  // Going to a message (a quote's original): once it is in the list, after the position above was
  // kept, it comes to the middle, takes the focus and is marked for a moment.
  const [marked, setMarked] = useState<string | null>(null)
  const reached = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (!goTo || reached.current === goTo.nonce) return
    const element = scroller.current?.querySelector<HTMLElement>(`[data-message-id="${goTo.id}"]`)
    if (!element) return
    reached.current = goTo.nonce
    element.scrollIntoView({ block: 'center' })
    element.focus({ preventScroll: true })
    setMarked(goTo.id)
  }, [goTo, items])
  useEffect(() => {
    if (!marked) return
    const timer = setTimeout(() => setMarked(null), MARK_MS)
    return () => clearTimeout(timer)
  }, [marked])

  // The top of the list in view: ask for the page before it.
  useEffect(() => {
    const sentinel = top.current
    const root = scroller.current
    if (!sentinel || !root || !hasOlder) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loadingOlder) onLoadOlder()
      },
      { root, rootMargin: '400px 0px 0px 0px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasOlder, loadingOlder, onLoadOlder])

  function onScroll() {
    const element = scroller.current
    if (!element) return
    const wasAtBottom = atBottom.current
    atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX
    if (atBottom.current && unseen) setUnseen(0)
    if (atBottom.current && !wasAtBottom) seen.current?.()
  }

  function toBottom() {
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
    setUnseen(0)
  }


  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scroller} onScroll={onScroll} {...longPress} role="log" aria-label={t('messages.list', { name: channelName })} className="min-h-0 flex-1 overflow-y-auto pb-3">
        {loading ? (
          <div className="flex flex-col gap-4 px-4 pt-4" aria-hidden="true">
            {['w-48', 'w-64', 'w-40'].map((width) => (
              <div key={width} className="flex gap-3">
                <Skeleton className="size-(--avatar-sm) rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className={`h-4 ${width}`} />
                </div>
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="px-4 pt-6 text-body text-muted">{t('messages.empty')}</p>
        ) : (
          <>
            {/* Always there, always the same height: showing "loading" must not push the conversation
                down, and taking the area away once the oldest page arrives moved the whole list up
                by its height (a short last page, found in M6: budget 7). */}
            <div ref={top} className="flex h-8 items-center justify-center text-small text-muted">
              {hasOlder && loadingOlder ? t('messages.loadingOlder') : null}
            </div>
            <ul className="flex flex-col">
              {items.map((item) => {
                if (item.kind === 'unread') {
                  return (
                    <li key={item.key} className="flex items-center gap-3 px-4 pt-3 pb-1">
                      {/* Ember: what asks for me (D1), never colour alone (the word says it). */}
                      <span aria-hidden="true" className="h-px flex-1 bg-attention" />
                      <span className="text-caption font-semibold text-attention-text">{t('messages.unreadLine')}</span>
                    </li>
                  )
                }
                if (item.kind === 'notice') {
                  const time = formatTime(item.message.created_at, locale)
                  if (isMemberNotice(item.message)) {
                    const event = item.message.member_event
                    return (
                      <Notice
                        key={item.key}
                        icon={memberIcon[event.action]}
                        text={t(memberNoticeKey(event), {
                          person: authorOf(event.user_id).name,
                          actor: event.actor_id ? authorOf(event.actor_id).name : '',
                        })}
                        time={time}
                      />
                    )
                  }
                  if (!isTaskNotice(item.message)) return null
                  const event = item.message.task_event
                  return (
                    <Notice
                      key={item.key}
                      icon={ListChecks}
                      text={t(taskNoticeKey(event), {
                        actor: authorOf(item.message.author_id).name,
                        title: event.title,
                        owner: event.owner_id ? authorOf(event.owner_id).name : '',
                        date: event.due_date ? formatDueDate(event.due_date, now, locale) : '',
                      })}
                      time={time}
                    />
                  )
                }
                if (item.kind === 'day') {
                  const label = dayLabel(item.at, now, locale)
                  return (
                    <li key={item.key} className="flex items-center gap-3 px-4 pt-4 pb-1">
                      <span aria-hidden="true" className="h-px flex-1 bg-divider" />
                      <span className="text-caption font-semibold text-muted first-letter:uppercase">
                        {'text' in label ? label.text : t(label.relative === 'today' ? 'messages.today' : 'messages.yesterday')}
                      </span>
                      <span aria-hidden="true" className="h-px flex-1 bg-divider" />
                    </li>
                  )
                }
                return (
                  <MessageRow
                    key={item.key}
                    message={item.message}
                    startsRun={item.startsRun}
                    author={authorOf(item.message.author_id)}
                    time={formatTime(item.message.created_at, locale)}
                    onRetry={onRetry}
                    onDiscard={onDiscard}
                    // My own name opens nothing; nor a name the directory does not know.
                    onOpenPerson={item.message.author_id && item.message.author_id !== myId ? onOpenPerson : undefined}
                    onActions={onActions}
                    quoteAuthor={item.message.reply_to ? authorOf(item.message.reply_to.author_id) : undefined}
                    onOpenQuote={onOpenQuote}
                    highlighted={item.message.id === marked}
                    // Only a message with files gets the addresses: the others' props stay the same.
                    fileUrls={item.message.attachments?.length ? fileUrls : undefined}
                    onOpenFile={onOpenFile}
                    signFile={item.message.attachments?.length ? signFile : undefined}
                    mentionKind={mentionKind}
                    myId={myId}
                    peopleOf={peopleOf}
                    onReact={onReact}
                  />
                )
              })}
            </ul>
          </>
        )}
      </div>
      {unseen > 0 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <Button size="sm" icon={ArrowDown} className="pointer-events-auto shadow-overlay" onClick={toBottom}>
            {t('messages.newMessages')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
