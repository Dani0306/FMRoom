import { Link } from '@tanstack/react-router'
import { ArrowLeft, Hash, Lock, Users } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconLink } from '@/components/ui/IconLink.tsx'
import { pluralForm } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'

type ChannelHeaderProps = {
  /** The channel's name, or the other person's name for a direct message. */
  name: string
  kind: 'public' | 'private' | 'dm'
  topic: string | null
  /** A direct message's other person, for their picture. */
  personAvatarUrl?: string | null
  /** How many are in it (channels only). C5 makes this the button that opens the list. */
  memberCount?: number
}

/** The conversation's top: on a phone a way back to the list; then what this channel is. */
export function ChannelHeader({ name, kind, topic, personAvatarUrl = null, memberCount }: ChannelHeaderProps) {
  const t = useT()
  const locale = useLocale()
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-divider px-2 md:px-4">
      <IconLink icon={ArrowLeft} label={t('nav.backToList')} link={<Link to="/channels" />} className="md:hidden" />
      {kind === 'dm' ? (
        <Avatar name={name} src={personAvatarUrl} size="sm" decorative />
      ) : (
        <Icon icon={kind === 'private' ? Lock : Hash} size="sm" className="text-muted" label={kind === 'private' ? t('nav.private') : undefined} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 data-channel-heading tabIndex={-1} className="truncate text-body font-semibold outline-none">
          {name}
        </h1>
        {topic ? <p className="truncate text-small text-muted">{topic}</p> : null}
      </div>
      {kind !== 'dm' && memberCount !== undefined ? (
        <span className="flex shrink-0 items-center gap-1 text-small text-muted">
          <Icon icon={Users} size="sm" />
          {t(`channel.members.${pluralForm(locale, memberCount)}`, { count: memberCount })}
        </span>
      ) : null}
    </header>
  )
}
