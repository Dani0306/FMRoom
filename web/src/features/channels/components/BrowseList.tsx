import { Hash } from 'lucide-react'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { pluralForm } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { BrowseChannel } from '../api.ts'

type BrowseListProps = {
  /** Already filtered. */
  channels: BrowseChannel[]
  /** Nothing cached yet: the skeleton (only ever on the very first load). */
  loading: boolean
  /** Something was typed in the filter: an empty list then says "Nada coincide." */
  filtering: boolean
  /** The channel being joined right now, if any. */
  joiningId: string | null
  onJoin: (channel: BrowseChannel) => void
}

/** The public channels I can join: name, topic, how many are in it, and Join. */
export function BrowseList({ channels, loading, filtering, joiningId, onJoin }: BrowseListProps) {
  const t = useT()
  const locale = useLocale()

  if (loading) {
    return (
      <div className="flex flex-col divide-y divide-divider" aria-hidden="true">
        {['w-32', 'w-24', 'w-40'].map((width) => (
          <div key={width} className="flex min-h-16 items-center gap-3 py-3">
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className={`h-4 ${width}`} />
              <Skeleton className="h-3 w-48" />
            </div>
            <Skeleton className="h-(--control-height-sm) w-20" />
          </div>
        ))}
      </div>
    )
  }

  if (channels.length === 0) {
    return <p className="text-body text-muted">{t(filtering ? 'nav.noMatch' : 'browse.empty')}</p>
  }

  return (
    <ul className="flex flex-col divide-y divide-divider">
      {channels.map((channel) => (
        <li key={channel.id} className="flex min-h-16 items-center gap-3 py-3">
          <Icon icon={Hash} size="sm" className="shrink-0 self-start pt-1 text-muted" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-body font-medium break-words">{channel.name}</span>
            {channel.topic ? <span className="line-clamp-2 text-small break-words text-muted">{channel.topic}</span> : null}
            <span className="text-caption text-muted">
              {t(`channel.members.${pluralForm(locale, channel.member_count)}`, { count: channel.member_count })}
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={joiningId === channel.id}
            disabled={joiningId !== null && joiningId !== channel.id}
            onClick={() => onJoin(channel)}
            aria-label={t('browse.joinNamed', { name: channel.name })}
          >
            {t('browse.join')}
          </Button>
        </li>
      ))}
    </ul>
  )
}
