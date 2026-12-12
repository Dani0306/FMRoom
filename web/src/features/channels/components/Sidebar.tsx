import { Link } from '@tanstack/react-router'
import { Compass, Hash, ListTodo, Lock, Plus, Search } from 'lucide-react'
import { useState, type ReactNode, type Ref } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { Mark } from '@/components/ui/Mark.tsx'
import { NavItem } from '@/components/ui/NavItem.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { filterRows, type SidebarRow } from '../sidebar.ts'

export type SidebarPage = 'browse' | 'tasks' | 'settings' | null

type SidebarProps = {
  channels: SidebarRow[]
  directMessages: SidebarRow[]
  /** The first admin's channels they are not in (A9): read-only, shown last. */
  otherChannels?: SidebarRow[]
  /** Nothing cached yet: show the skeleton (only ever on the very first load). */
  loading: boolean
  currentChannelId: string | null
  currentPage: SidebarPage
  me: { id: string; name: string; avatarUrl: string | null } | null
  avatarUrlOf: (personId: string) => string | null
  /** Opens "Crear canal". */
  onCreateChannel: () => void
  createButtonRef?: Ref<HTMLButtonElement>
  /** Opens "Nuevo mensaje directo". */
  onStartDm: () => void
  startDmButtonRef?: Ref<HTMLButtonElement>
}

/**
 * My channels, then my direct messages, each by last activity; a field that filters them and
 * offers a message search; Browse, Tasks, and me (Settings). In the page's theme (035): a soft
 * panel in light, forge black in dark.
 */
export function Sidebar({
  channels,
  directMessages,
  otherChannels = [],
  loading,
  currentChannelId,
  currentPage,
  me,
  avatarUrlOf,
  onCreateChannel,
  createButtonRef,
  onStartDm,
  startDmButtonRef,
}: SidebarProps) {
  const t = useT()
  const [query, setQuery] = useState('')
  const typed = query.trim()
  const shownChannels = filterRows(channels, query)
  const shownMessages = filterRows(directMessages, query)
  const shownOthers = filterRows(otherChannels, query)
  const nothingAtAll = !loading && channels.length === 0 && directMessages.length === 0

  return (
    <nav aria-label={t('nav.sidebar')} className="safe-bottom flex h-full min-h-0 w-full flex-col bg-shell text-text md:border-e md:border-divider">
      <div className="flex items-center px-4 pt-4 pb-3">
        <Mark size="sm" />
      </div>
      <div className="px-3 pb-2">
        <Input
          type="search"
          icon={Search}
          aria-label={t('nav.search')}
          placeholder={t('nav.search')}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="flex flex-col px-2">
        <NavItem icon={Compass} label={t('page.browse')} link={<Link to="/browse" />} current={currentPage === 'browse'} />
        <NavItem icon={ListTodo} label={t('page.tasks')} link={<Link to="/tasks" />} current={currentPage === 'tasks'} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {loading ? (
          <SidebarSkeleton />
        ) : (
          <>
            {/* The heading stays, with its "+", even with no channel to list. */}
            <RowGroup
              id="sidebar-channels"
              title={t('nav.channels')}
              action={
                <IconButton ref={createButtonRef} icon={Plus} label={t('channel.create.open')} size="sm" onClick={onCreateChannel} />
              }
            >
              {shownChannels.map((row) => (
                <li key={row.id}>
                  <NavItem
                    icon={row.kind === 'private' ? Lock : Hash}
                    label={row.name}
                    description={row.kind === 'private' ? t('nav.private') : undefined}
                    link={<Link to="/c/$channelId" params={{ channelId: row.id }} />}
                    current={row.id === currentChannelId}
                    unread={row.unread}
                    mentions={row.mentions}
                    muted={row.muted}
                  />
                </li>
              ))}
            </RowGroup>
            {nothingAtAll ? (
              <div className="flex flex-col items-start gap-2 px-2 pt-2">
                <p className="text-small text-muted">{t('nav.noChannels')}</p>
                <Link to="/browse" className="text-small">
                  {t('page.browse')}
                </Link>
              </div>
            ) : null}
            {/* Always there, with its "+": the way to start a conversation with someone. */}
            <RowGroup
              id="sidebar-direct"
              title={t('nav.directMessages')}
              action={<IconButton ref={startDmButtonRef} icon={Plus} label={t('dm.start')} size="sm" onClick={onStartDm} />}
            >
              {shownMessages.map((row) => (
                <li key={row.id}>
                  <NavItem
                    leading={<Avatar name={row.name} src={row.personId ? avatarUrlOf(row.personId) : null} colorKey={row.personId} size="xs" decorative />}
                    label={row.name}
                    link={<Link to="/c/$channelId" params={{ channelId: row.id }} />}
                    current={row.id === currentChannelId}
                    unread={row.unread}
                    mentions={row.mentions}
                    muted={row.muted}
                  />
                </li>
              ))}
            </RowGroup>
            {shownOthers.length > 0 ? (
              <RowGroup id="sidebar-others" title={t('nav.otherChannels')}>
                {shownOthers.map((row) => (
                  <li key={row.id}>
                    <NavItem
                      icon={row.kind === 'private' ? Lock : Hash}
                      label={row.name}
                      description={t('nav.readOnly')}
                      link={<Link to="/c/$channelId" params={{ channelId: row.id }} />}
                      current={row.id === currentChannelId}
                    />
                  </li>
                ))}
              </RowGroup>
            ) : null}
            {typed && shownChannels.length === 0 && shownMessages.length === 0 && shownOthers.length === 0 ? (
              <p className="px-2 pt-4 pb-1 text-small text-muted">{t('nav.noMatch')}</p>
            ) : null}
            {typed ? (
              <div className="pt-2">
                <NavItem icon={Search} label={t('nav.searchMessages', { query: typed })} link={<Link to="/search" search={currentChannelId ? { q: typed, in: currentChannelId } : { q: typed }} />} />
              </div>
            ) : null}
          </>
        )}
      </div>

      {me ? (
        <div className="border-t border-divider p-2">
          <NavItem
            leading={<Avatar name={me.name} src={me.avatarUrl} colorKey={me.id} size="xs" decorative />}
            label={me.name}
            description={t('page.settings')}
            link={<Link to="/settings" />}
            current={currentPage === 'settings'}
          />
        </div>
      ) : null}
    </nav>
  )
}

function RowGroup({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="pt-4">
      <div className="flex items-center justify-between gap-2 pr-1">
        <h2 id={id} className="px-2 pb-1 text-caption font-semibold text-muted">
          {title}
        </h2>
        {action}
      </div>
      <ul className="flex flex-col">{children}</ul>
    </section>
  )
}

/** Shaped like the rows it stands in for. */
function SidebarSkeleton() {
  return (
    <div className="flex flex-col pt-4" aria-hidden="true">
      <Skeleton className="mx-2 mb-2 h-3 w-16" />
      {['w-28', 'w-20', 'w-32', 'w-24', 'w-16'].map((width) => (
        <div key={width} className="flex h-11 items-center gap-2 px-2">
          <Skeleton className="size-4" />
          <Skeleton className={`h-3 ${width}`} />
        </div>
      ))}
    </div>
  )
}
