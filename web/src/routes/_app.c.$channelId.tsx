import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { ChannelHeader } from '@/features/channels/components/ChannelHeader.tsx'
import { useMyChannels } from '@/features/channels/queries.ts'
import { avatarUrl, useDirectory } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'
import { clearLastChannel, getLastChannel, setLastChannel } from '@/lib/last-channel.ts'

export const Route = createFileRoute('/_app/c/$channelId')({ component: ChannelPage })

// The conversation pane: its header now, its messages in M2. Saves itself as the last channel
// once it is known to be mine, here and not in `beforeLoad` (a hover preload runs that too).
function ChannelPage() {
  const t = useT()
  const { channelId } = Route.useParams()
  const { data: channels } = useMyChannels()
  const { data: directory } = useDirectory()
  const channel = channels?.find((item) => item.id === channelId)
  const notMine = channels !== undefined && !channel

  useEffect(() => {
    if (channel) setLastChannel(channel.id)
    // Never send `/` back to an address that does not open.
    else if (notMine && getLastChannel() === channelId) clearLastChannel()
  }, [channel, notMine, channelId])

  if (notMine) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
        <InlineAlert tone="neutral">{t('channel.notFound')}</InlineAlert>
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
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader
        name={channel.kind === 'dm' ? (person?.display_name ?? '') : (channel.name ?? '')}
        kind={channel.kind}
        topic={channel.topic}
        personAvatarUrl={avatarUrl(person?.avatar_path ?? null)}
        memberCount={channel.member_count}
      />
      {/* M2: the messages and the composer. */}
      <div className="flex-1" />
    </div>
  )
}
