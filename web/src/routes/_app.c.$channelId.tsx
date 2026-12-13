import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Archive, Eye, WifiOff } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import type { PanelView } from '@/features/channels/channel-panel.tsx'
import type { TaskDraft } from '@/features/tasks/task-panel.tsx'
import { ChannelHeader } from '@/features/channels/components/ChannelHeader.tsx'
import { readThrough, useChannelMembers, useMyChannels, useOtherChannels } from '@/features/channels/queries.ts'
import { asViewOnly } from '@/features/channels/api.ts'
import { areaLine, avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useReportFocus } from '@/features/notifications/focus.ts'
import { Composer } from '@/features/messages/components/Composer.tsx'
import { MessageList } from '@/features/messages/components/MessageList.tsx'
import type { Author } from '@/features/messages/components/MessageRow.tsx'
import { toListItems } from '@/features/messages/group.ts'
import { messageActions } from '@/features/messages/actions.ts'
import { signFile, type Attachment, type Message, type Quote, type Reaction } from '@/features/messages/api.ts'
import { useChanges, useReact, useSending } from '@/features/messages/mutations.ts'
import { loadThrough, useFileUrls, useMessageTopics, useMessages, useOutbox } from '@/features/messages/queries.ts'
import { useAttachments } from '@/features/messages/attachments/use-attachments.ts'
import type { Recorded } from '@/features/messages/voice/recorder.ts'
import type { Refusal } from '@/features/messages/attachments/limits.ts'
import { mergeForDisplay, quoteOf } from '@/features/messages/thread.ts'
import { isEveryoneWord, type Mentionable } from '@/features/messages/mentions.ts'
import { getDraft, setDraft } from '@/lib/drafts.ts'
import { useOnline } from '@/lib/use-online.ts'
import { useT } from '@/lib/i18n/index.ts'
import { clearLastChannel, getLastChannel, setLastChannel } from '@/lib/last-channel.ts'

const MESSAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// `at`: a message to go to on opening (a search result, O5), as a pressed quote does.
export const Route = createFileRoute('/_app/c/$channelId')({
  validateSearch: (search: Record<string, unknown>): { at?: string } =>
    typeof search.at === 'string' && MESSAGE_ID.test(search.at) ? { at: search.at } : {},
  component: ChannelPage,
})

// The member panel and channel settings load the first time a header button is pressed.
const ChannelPanel = lazy(() => import('@/features/channels/channel-panel.tsx'))
// The Tareas tab's content (O6), loaded with it.
const TaskPanel = lazy(() => import('@/features/tasks/task-panel.tsx'))
// A person's card (their name on a message), likewise on the first press (M3).
const PersonCardOpener = lazy(() => import('@/features/channels/person-card.tsx'))
// A message's actions (one menu for the conversation) and the question before deleting (M4).
const loadMessageActions = () => import('@/features/messages/message-actions.tsx')
// A picture at full size (M6), on the first press of one.
// What every browser draws in an <img>: anything else (HEIC) is shown through its small copy.
const DRAWABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
const Lightbox = lazy(() => import('@/components/ui/Lightbox.tsx').then((module) => ({ default: module.Lightbox })))
const MessageActions = lazy(loadMessageActions)
// The bell's choice of notification level (O3), loaded on its first press.
const NotifyMenu = lazy(() => import('@/features/channels/notify-menu.tsx'))

// The conversation pane: its header now, its messages in M2. Saves itself as the last channel
// once it is known to be mine, here and not in `beforeLoad` (a hover preload runs that too).
function ChannelPage() {
  const t = useT()
  const { channelId } = Route.useParams()
  const { data: channels } = useMyChannels()
  const { data: directory } = useDirectory()
  const { data: me } = useMyProfile()
  // The first admin also reads channels they are not in (A9): found among their others, read-only.
  const founder = me?.founder === true
  const mine = channels?.find((item) => item.id === channelId)
  // Asked only when the channel is not mine: opening my own channel stays one read (budget 8).
  const { data: others } = useOtherChannels(founder && channels !== undefined && !mine)
  const other = mine ? undefined : others?.find((item) => item.id === channelId)
  const channel = useMemo(() => mine ?? (other ? asViewOnly(other) : undefined), [mine, other])
  const viewOnly = channel?.viewOnly === true
  const notMine = channels !== undefined && (!founder || others !== undefined) && !channel
  const client = useQueryClient()
  const online = useOnline()
  const conversation = useMessages(channelId, channel !== undefined)
  const outbox = useOutbox(client)
  // Addresses for the pictures shown, mine on their way included: one request (M6).
  const fileUrls = useFileUrls([...(conversation.data?.pages.flat() ?? []), ...outbox.filter((entry) => entry.channel_id === channelId)])
  const sending = useSending(me?.id ?? null)
  const { fetchNextPage } = conversation
  const loadOlder = useCallback(() => void fetchNextPage(), [fetchNextPage])
  // One Author object per person, rebuilt only when the directory changes: the rows are memoized,
  // and a new object per render would re-render every row on every new message (budget 9).
  const authors = useMemo(() => {
    const byId = new Map<string, Author>()
    for (const person of directory ?? []) {
      byId.set(person.id, {
        name: person.display_name ?? '',
        avatarUrl: avatarUrl(person.avatar_path),
        former: person.status === 'removed',
        areas: areaLine(person.areas),
      })
    }
    return byId
  }, [directory])
  // Mentions (O2): who a username is, for chips (one lookup per directory change, stable for rows).
  const idOfUsername = useMemo(() => new Map((directory ?? []).flatMap((person) => (person.username ? [[person.username, person.id] as const] : []))), [directory])
  const myId = me?.id ?? null
  // While this conversation is in focus, no push about it reaches me (O4).
  useReportFocus(channelId, myId, channel !== undefined && channel.archived_at === null && !viewOnly)
  // Live while open, for a channel I read without being in it (A9): its topic is not among mine.
  useMessageTopics(client, viewOnly ? [channelId] : [], viewOnly, myId)
  const mentionKind = useCallback(
    (username: string, mentions: string[]) => {
      // @all and @todos (O9): a chip when the message mentioned anyone; mine when it reached me.
      if (isEveryoneWord(username)) return mentions.length === 0 ? null : myId && mentions.includes(myId) ? ('self' as const) : ('other' as const)
      const id = idOfUsername.get(username)
      if (!id || !mentions.includes(id)) return null
      return id === myId ? ('self' as const) : ('other' as const)
    },
    [idOfUsername, myId],
  )
  // Who an `@` can mention here: the conversation's members, asked for on the first `@` (one request).
  const [mentionsWanted, setMentionsWanted] = useState<string | null>(null)
  const { data: members } = useChannelMembers(channelId, mentionsWanted === channelId)
  const mentionables = useMemo<Mentionable[] | null>(() => {
    if (!members) return null
    const byId = new Map((directory ?? []).map((person) => [person.id, person]))
    return members.flatMap((member) => {
      const person = byId.get(member.user_id)
      return person && person.id !== myId && person.status === 'active' && person.username
        ? [{ id: person.id, name: person.display_name ?? person.username, username: person.username, avatarUrl: avatarUrl(person.avatar_path) }]
        : []
    })
  }, [members, directory, myId])
  const someone = useMemo<Author>(() => ({ name: t('messages.someone'), avatarUrl: null, former: false, areas: '' }), [t])
  const authorOf = useCallback((id: string | null): Author => (id ? authors.get(id) : undefined) ?? someone, [authors, someone])
  const [panel, setPanel] = useState<{ open: boolean; view: PanelView; loaded: boolean }>({ open: false, view: 'members', loaded: false })
  const tasksButton = useRef<HTMLButtonElement>(null)
  // A task from a message (O6): the Tareas tab opens with the form filled in.
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null)
  // Closed to go to a task's message: the message takes the focus, not the button that opened the panel.
  const [toMessage, setToMessage] = useState(false)
  const membersButton = useRef<HTMLButtonElement>(null)
  const settingsButton = useRef<HTMLButtonElement>(null)
  // The bell pressed, while its menu is open; `notifyLoaded` keeps the menu mounted once loaded.
  const [notifyAnchor, setNotifyAnchor] = useState<HTMLButtonElement | null>(null)
  const [notifyLoaded, setNotifyLoaded] = useState(false)
  // One callback for every row (memoized rows, budget 9); the name pressed gets the focus back.
  const [card, setCard] = useState<{ open: boolean; personId: string | null; key: number }>({ open: false, personId: null, key: 0 })
  const cardTrigger = useRef<HTMLElement | null>(null)
  const openPerson = useCallback((personId: string, trigger: HTMLElement) => {
    cardTrigger.current = trigger
    setCard((state) => ({ open: true, personId, key: state.key + 1 }))
  }, [])

  // Editing one of my messages: the composer holds it (keyed by it), its text kept if saving fails.
  const changes = useChanges()
  // Reactions (M9): optimistic; a refusal puts the chips back and says so.
  const toggleReaction = useReact(myId)
  const react = useCallback(
    async (message: Message, emoji: Reaction['emoji']) => {
      if (await toggleReaction(message, emoji)) showToast({ title: t('reactions.failed'), tone: 'danger' })
    },
    [toggleReaction, t],
  )
  const peopleOf = useCallback(
    (ids: string[]) => ids.map((id) => (id === myId ? t('reactions.you') : authorOf(id).name)).join(', '),
    [authorOf, myId, t],
  )
  const [editing, setEditing] = useState<{ message: Message; text: string } | null>(null)
  // The actions menu: which message, placed against what (its "…", or the row long-pressed).
  const [actionsFor, setActionsFor] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const [actionsLoaded, setActionsLoaded] = useState(false)
  const openActions = useCallback((id: string, anchor: HTMLElement) => {
    setActionsLoaded(true)
    setActionsFor({ id, anchor })
  }, [])
  // Ready before the first press: loaded once the conversation is idle.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 1500))
    idle(() => void loadMessageActions())
  }, [])
  // Answering a message (M5): the composer shows it; the send carries its quote.
  const [replying, setReplying] = useState<{ quote: Quote; name: string } | null>(null)
  // A quote was pressed: its original, loaded if it was not, is gone to (a new nonce each press).
  const [goTo, setGoTo] = useState<{ id: string; nonce: number } | null>(null)
  const openQuote = useCallback(
    async (messageId: string) => {
      try {
        const where = await loadThrough(client, channelId, messageId)
        if (where === 'here') setGoTo({ id: messageId, nonce: Date.now() })
        else if (where === 'tooFar') showToast({ title: t('messages.quoteTooFar') })
      } catch {
        showToast({ title: t('auth.error.network'), tone: 'danger' })
      }
    },
    [client, channelId, t],
  )
  // Opened at a message (a search result, O5): once the newest page is here, go to it as a pressed
  // quote does (up to 1,000 back), then take `at` out of the address so a reload stays put.
  const { at } = Route.useSearch()
  const navigateTo = useNavigate()
  const known = channel !== undefined
  const pageReady = conversation.data !== undefined
  const handledAt = useRef<string | null>(null)
  useEffect(() => {
    if (!at || !known || !pageReady || handledAt.current === at) return
    // Once per address (React runs an effect twice in development), after this render.
    handledAt.current = at
    queueMicrotask(() => void openQuote(at))
    void navigateTo({ to: '/c/$channelId', params: { channelId }, search: {}, replace: true })
  }, [at, known, pageReady, openQuote, navigateTo, channelId])
  // The files attached to the message being written (M6); a refusal says why, before any upload.
  const onRefused = useCallback(
    (refusals: Refusal[]) => {
      for (const refusal of refusals) {
        showToast({ title: refusal.kind === 'tooBig' ? t('attach.tooBig', { name: refusal.name }) : t('attach.tooMany'), tone: 'danger' })
      }
    },
    [t],
  )
  const files = useAttachments(channelId, onRefused)
  // A file dragged over the conversation: the drop zone shows, and a drop attaches it.
  const [dragging, setDragging] = useState(false)
  // A picture at full size: its address is asked for on the press.
  const [viewing, setViewing] = useState<{ file: Attachment; src: string | null; trigger: HTMLElement } | null>(null)
  const download = useCallback(async (file: Attachment) => {
    // Downloaded under its own name, as it was sent.
    const link = document.createElement('a')
    link.href = await signFile(file.storage_path, file.file_name)
    link.rel = 'noopener'
    link.click()
  }, [])
  const openFile = useCallback(
    async (_messageId: string, file: Attachment, trigger: HTMLElement) => {
      try {
        if (file.kind === 'image') {
          setViewing({ file, src: null, trigger })
          // An original this browser cannot draw (HEIC outside Safari, 037) is shown through its
          // small copy; "Descargar" still gives the file as sent.
          const shown = DRAWABLE.has(file.mime_type) ? file.storage_path : (file.thumb_path ?? file.storage_path)
          const src = await signFile(shown)
          setViewing((current) => (current?.file.id === file.id ? { ...current, src } : current))
          return
        }
        await download(file)
      } catch {
        setViewing(null)
        showToast({ title: t('files.unavailable'), tone: 'danger' })
      }
    },
    [t, download],
  )
  // A recorded voice note (M7): into a new message's folder with its length and peaks, then sent as
  // its own message, answering what the composer was answering. A failure throws: the panel offers
  // Reintentar, and nothing was sent.
  const replyingRef = useRef(replying)
  useEffect(() => {
    replyingRef.current = replying
  }, [replying])
  const sendVoice = useCallback(
    async (recorded: Recorded, onProgress: (share: number) => void) => {
      const messageId = crypto.randomUUID()
      const work = await import('@/features/messages/attachments/work.ts')
      const attachment = await work.attach(recorded.file, { channelId, messageId, id: crypto.randomUUID() }, onProgress, new AbortController().signal, {
        durationMs: recorded.durationMs,
        waveform: recorded.waveform,
      })
      sending.send(channelId, '', replyingRef.current?.quote ?? null, { messageId, attachments: [attachment] })
      setReplying(null)
    },
    [channelId, sending],
  )
  // My read marker as it was when I opened this conversation: "Nuevos" goes above what came after
  // it, and stays while I am here (O1).
  const [openedRead, setOpenedRead] = useState<{ channelId: string; at: string; until: string } | null>(null)
  const opened = channels?.find((item) => item.id === channelId)
  if (opened && openedRead?.channelId !== channelId) {
    setOpenedRead({ channelId, at: opened.last_read_at, until: opened.last_message_at ?? opened.last_read_at })
  }
  // The newest message has been on screen: read up to it, at once here and then everywhere (O1).
  const marked = useRef<string | null>(null)
  const seenNewest = useCallback(
    (message: Message) => {
      if (marked.current === message.id) return
      marked.current = message.id
      // Not stored (offline, say): asked again the next time the newest message is on screen.
      void readThrough(client, message.channel_id, message.created_at).catch(() => {
        marked.current = null
      })
    },
    [client],
  )
  // Another conversation: whatever was being edited, answered or opened belonged to the last one.
  const [editingIn, setEditingIn] = useState(channelId)
  if (editingIn !== channelId) {
    setEditingIn(channelId)
    setEditing(null)
    setReplying(null)
    setActionsFor(null)
    setGoTo(null)
    setViewing(null)
  }

  // Was this channel mine while I was looking at it? Then losing it means I was taken out.
  const [seen, setSeen] = useState<string | null>(null)
  if (channel && seen !== channelId) setSeen(channelId)
  const removedWhileHere = notMine && seen === channelId

  useEffect(() => {
    if (channel) setLastChannel(channel.id)
    // Never send `/` back to an address that does not open.
    else if (notMine && getLastChannel() === channelId) clearLastChannel()
  }, [channel, notMine, channelId])

  if (notMine) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
        <InlineAlert tone="neutral">{t(removedWhileHere ? 'channel.removed' : 'channel.notFound')}</InlineAlert>
        <Link to="/browse" className="self-start text-small">
          {t('page.browse')}
        </Link>
      </main>
    )
  }

  if (!channel) {
    // Nothing cached yet (a first open): the header's shape, never a spinner.
    return (
      <div className="flex min-h-14 items-center gap-2 border-b border-divider px-4" aria-hidden="true">
        <Skeleton className="size-4" />
        <Skeleton className="h-4 w-40" />
      </div>
    )
  }

  const person = channel.kind === 'dm' ? directory?.find((item) => item.id === channel.dm_user_id) : undefined
  const channelName = channel.kind === 'dm' ? (person?.display_name ?? '') : (channel.name ?? '')
  const canEdit = channel.kind !== 'dm' && (channel.role === 'admin' || (me?.role === 'admin' && me.status === 'active'))
  const openPanel = (view: PanelView) => {
    setToMessage(false)
    setPanel({ open: true, view, loaded: true })
  }
  const shown = mergeForDisplay(conversation.data, outbox, channel.id)
  const actionMessage = actionsFor ? shown.find((message) => message.id === actionsFor.id) : undefined
  const actions = actionMessage
    ? messageActions(actionMessage, {
        myId: me?.id ?? null,
        canModerate: channel.kind !== 'dm' && (channel.role === 'admin' || (me?.role === 'admin' && me.status === 'active')),
        readOnly: channel.archived_at !== null || viewOnly,
        canWrite: channel.archived_at === null && person?.status !== 'removed' && !viewOnly,
      })
    : []

  // Reactions where I may write (M9): not archived, not a direct message with someone removed.
  const canReact = channel.archived_at === null && person?.status !== 'removed' && !viewOnly
  // Files may be attached where I may write, and not while editing (M6).
  const canAttach = channel.archived_at === null && person?.status !== 'removed' && editing === null && !viewOnly

  async function saveEdit(message: Message, text: string) {
    setEditing(null)
    if (text === message.body) return
    const failed = await changes.edit(message, text)
    if (failed) {
      showToast({ title: t('messages.editFailed'), tone: 'danger' })
      setEditing({ message, text })
    }
  }

  async function remove(message: Message) {
    // Its "…" is gone with it: the conversation's heading takes the focus.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-channel-heading]')?.focus())
    if (editing?.message.id === message.id) setEditing(null)
    const failed = await changes.remove(message)
    if (failed) showToast({ title: t('messages.deleteFailed'), tone: 'danger' })
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      // A file dropped anywhere on the conversation attaches to the message being written (M6).
      onDragOver={(event) => {
        if (!canAttach || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        if (!dragging) setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        if (!canAttach || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(false)
        files.add(Array.from(event.dataTransfer.files))
      }}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-overlay border-2 border-dashed border-action bg-surface/90">
          <p className="text-body font-semibold text-text">{t('attach.drop')}</p>
        </div>
      ) : null}
      <ChannelHeader
        name={channelName}
        kind={channel.kind}
        topic={channel.topic}
        personAvatarUrl={avatarUrl(person?.avatar_path ?? null)}
        personId={person?.id ?? null}
        personUsername={person?.username ?? null}
        personRemoved={person?.status === 'removed'}
        memberCount={channel.member_count}
        onOpenMembers={() => openPanel('members')}
        onOpenSettings={canEdit ? () => openPanel('settings') : undefined}
        onOpenTasks={() => {
          setTaskDraft(null)
          openPanel('tasks')
        }}
        tasksButtonRef={tasksButton}
        membersButtonRef={membersButton}
        settingsButtonRef={settingsButton}
        notify={channel.archived_at === null && !viewOnly ? channel.notify : undefined}
        onOpenNotify={(bell) => {
          setNotifyLoaded(true)
          setNotifyAnchor(bell)
        }}
      />
      {online ? null : (
        <p role="status" className="flex items-center gap-2 border-b border-divider bg-surface-soft px-4 py-1.5 text-small text-muted">
          <Icon icon={WifiOff} size="sm" />
          {t('offline.line')}
        </p>
      )}
      <MessageList
        key={`list-${channel.id}`}
        items={toListItems(
          shown,
          new Set(conversation.data?.pages.flatMap((page) => (page.length ? [page.at(-1)!.id] : [])) ?? []),
          openedRead?.channelId === channel.id ? { after: openedRead.at, until: openedRead.until, myId: me?.id ?? null } : null,
        )}
        channelName={channelName}
        loading={conversation.data === undefined && conversation.isPending}
        myId={me?.id ?? null}
        authorOf={authorOf}
        hasOlder={conversation.hasNextPage}
        loadingOlder={conversation.isFetchingNextPage}
        onLoadOlder={loadOlder}
        onRetry={sending.retry}
        onDiscard={sending.discard}
        onOpenPerson={openPerson}
        onActions={openActions}
        onOpenQuote={openQuote}
        goTo={goTo}
        fileUrls={fileUrls}
        onOpenFile={openFile}
        signFile={signFile}
        onSeenNewest={viewOnly ? undefined : seenNewest}
        mentionKind={mentionKind}
        peopleOf={peopleOf}
        onReact={canReact ? react : undefined}
      />
      {channel.archived_at ? (
        <p className="flex items-center gap-2 border-t border-divider px-4 py-3 text-small text-muted">
          <Icon icon={Archive} size="sm" />
          {t('channel.archived')}
        </p>
      ) : viewOnly ? (
        <p className="flex items-center gap-2 border-t border-divider px-4 py-3 text-small text-muted">
          <Icon icon={Eye} size="sm" />
          {t('channel.viewOnly')}
        </p>
      ) : person?.status === 'removed' ? (
        <p className="border-t border-divider px-4 py-3 text-small text-muted">{t('composer.dmRemoved', { name: person.display_name ?? '' })}</p>
      ) : (
        <Composer
          key={`composer-${channel.id}-${editing?.message.id ?? 'draft'}`}
          channelName={channelName}
          toPerson={channel.kind === 'dm'}
          initialDraft={editing ? editing.text : getDraft(channel.id)}
          onDraftChange={editing ? () => {} : (text) => setDraft(channel.id, text)}
          onSend={
            editing
              ? (body) => void saveEdit(editing.message, body)
              : (body) => {
                  const { messageId, attachments } = files.current()
                  sending.send(channel.id, body, replying?.quote ?? null, messageId && attachments.length ? { messageId, attachments } : null)
                  files.sent()
                  setReplying(null)
                }
          }
          editing={editing !== null}
          onCancelEdit={() => setEditing(null)}
          replyingTo={replying ? { id: replying.quote.id, name: replying.name, body: replying.quote.body } : null}
          onCancelReply={() => setReplying(null)}
          files={canAttach ? files : undefined}
          onSendVoice={canAttach ? sendVoice : undefined}
          mentionables={mentionables}
          onWantMentions={() => setMentionsWanted(channel.id)}
        />
      )}
      {panel.loaded ? (
        <Suspense fallback={null}>
          <ChannelPanel
            key={`panel-${channel.id}`}
            channel={channel}
            open={panel.open}
            view={panel.view}
            onOpenChange={(open) => setPanel((state) => ({ ...state, open }))}
            onViewChange={(view) => setPanel((state) => ({ ...state, view }))}
            returnFocus={toMessage ? false : panel.view === 'settings' ? settingsButton : panel.view === 'tasks' ? tasksButton : membersButton}
            title={channelName}
            tasks={
              <Suspense fallback={null}>
                <TaskPanel
                  key={`tasks-${channel.id}`}
                  channel={channel}
                  draft={taskDraft}
                  onOpenMessage={(messageId) => {
                    setToMessage(true)
                    setPanel((state) => ({ ...state, open: false }))
                    void openQuote(messageId)
                  }}
                />
              </Suspense>
            }
          />
        </Suspense>
      ) : null}
      {actionsLoaded ? (
        <Suspense fallback={null}>
          <MessageActions
            key={`actions-${channel.id}`}
            message={actions.length > 0 ? (actionMessage ?? null) : null}
            anchor={actionsFor?.anchor ?? null}
            actions={actions}
            onClose={() => setActionsFor(null)}
            onCopy={(message) => void navigator.clipboard?.writeText(message.body).then(() => showToast({ title: t('messages.copied') }))}
            onTask={(message) => {
              setTaskDraft({ key: Date.now(), body: message.body, sourceMessageId: message.id })
              openPanel('tasks')
            }}
            onReply={(message) => {
              setEditing(null)
              setReplying({ quote: quoteOf(message), name: authorOf(message.author_id).name })
            }}
            onEdit={(message) => {
              setReplying(null)
              setEditing({ message, text: message.body })
            }}
            onDelete={(message) => void remove(message)}
            myId={me?.id ?? null}
            onReact={canReact ? react : undefined}
          />
        </Suspense>
      ) : null}
      {notifyLoaded ? (
        <Suspense fallback={null}>
          <NotifyMenu
            key={`notify-${channel.id}`}
            channelId={channel.id}
            myId={me?.id ?? null}
            level={channel.notify}
            anchor={notifyAnchor}
            onClose={() => setNotifyAnchor(null)}
          />
        </Suspense>
      ) : null}
      {viewing ? (
        <Suspense fallback={null}>
          <Lightbox
            open
            onOpenChange={(open) => (open ? undefined : setViewing(null))}
            src={viewing.src}
            alt={viewing.file.file_name}
            width={viewing.file.width ?? 1}
            height={viewing.file.height ?? 1}
            finalFocus={() => viewing.trigger}
            onDownload={() => void download(viewing.file)}
          />
        </Suspense>
      ) : null}
      {card.personId ? (
        <Suspense fallback={null}>
          <PersonCardOpener
            key={`card-${card.key}`}
            personId={card.personId}
            open={card.open}
            onOpenChange={(open) => setCard((state) => ({ ...state, open }))}
            returnFocus={cardTrigger}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
