import { createFileRoute, Link } from '@tanstack/react-router'
import { Archive } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import type { PanelView } from '@/features/channels/channel-panel.tsx'
import { ChannelHeader } from '@/features/channels/components/ChannelHeader.tsx'
import { useMyChannels } from '@/features/channels/queries.ts'
import { avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'
import { clearLastChannel, getLastChannel, setLastChannel } from '@/lib/last-channel.ts'

export const Route = createFileRoute('/_app/c/$channelId')({ component: ChannelPage })

// The member panel and channel settings load the first time a header button is pressed.
const ChannelPanel = lazy(() => import('@/features/channels/channel-panel.tsx'))

// The conversation pane: its header now, its messages in M2. Saves itself as the last channel
// once it is known to be mine, here and not in `beforeLoad` (a hover preload runs that too).
function ChannelPage() {
  const t = useT()
  const { channelId } = Route.useParams()
  const { data: channels } = useMyChannels()
  const { data: directory } = useDirectory()
  const { data: me } = useMyProfile()
  const channel = channels?.find((item) => item.id === channelId)
  const notMine = channels !== undefined && !channel
  const [panel, setPanel] = useState<{ open: boolean; view: PanelView; loaded: boolean }>({ open: false, view: 'members', loaded: false })
  const membersButton = useRef<HTMLButtonElement>(null)
  const settingsButton = useRef<HTMLButtonElement>(null)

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
  const canEdit = channel.kind !== 'dm' && (channel.role === 'admin' || (me?.role === 'admin' && me.status === 'active'))
  const openPanel = (view: PanelView) => setPanel({ open: true, view, loaded: true })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader
        name={channel.kind === 'dm' ? (person?.display_name ?? '') : (channel.name ?? '')}
        kind={channel.kind}
        topic={channel.topic}
        personAvatarUrl={avatarUrl(person?.avatar_path ?? null)}
        memberCount={channel.member_count}
        onOpenMembers={() => openPanel('members')}
        onOpenSettings={canEdit ? () => openPanel('settings') : undefined}
        membersButtonRef={membersButton}
        settingsButtonRef={settingsButton}
      />
      {channel.archived_at ? (
        <p className="flex items-center gap-2 border-b border-divider px-4 py-2 text-small text-muted">
          <Icon icon={Archive} size="sm" />
          {t('channel.archived')}
        </p>
      ) : null}
      {/* M2: the messages and the composer. */}
      <div className="flex-1" />
      {panel.loaded ? (
        <Suspense fallback={null}>
          <ChannelPanel
            key={channel.id}
            channel={channel}
            open={panel.open}
            view={panel.view}
            onOpenChange={(open) => setPanel((state) => ({ ...state, open }))}
            onViewChange={(view) => setPanel((state) => ({ ...state, view }))}
            returnFocus={panel.view === 'settings' ? settingsButton : membersButton}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
