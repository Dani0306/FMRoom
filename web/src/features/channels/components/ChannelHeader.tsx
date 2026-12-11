import { Link } from '@tanstack/react-router'
import { ArrowLeft, Hash, ListTodo, Lock, Settings, Users } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { IconLink } from '@/components/ui/IconLink.tsx'
import type { Ref } from 'react'
import { notifyLabel, pluralForm } from '@/lib/format.ts'
import { notifyIcon } from '../notify-icons.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'

type ChannelHeaderProps = {
  /** The channel's name, or the other person's name for a direct message. */
  name: string
  kind: 'public' | 'private' | 'dm'
  topic: string | null
  /** A direct message's other person, for their picture. */
  personAvatarUrl?: string | null
  /** A direct message's other person's id: their color behind the initials (035). */
  personId?: string | null
  /** A direct message's other person: their username under the name, and whether they left FMRoom. */
  personUsername?: string | null
  personRemoved?: boolean
  /** How many are in it (channels only): the button that opens the member panel. */
  memberCount?: number
  onOpenMembers?: () => void
  /** Only for those who may change the channel. */
  onOpenSettings?: () => void
  membersButtonRef?: Ref<HTMLButtonElement>
  settingsButtonRef?: Ref<HTMLButtonElement>
  /** My notification level here (O3), and the bell that opens the choice; left out when archived. */
  notify?: 'all' | 'mentions' | 'none'
  onOpenNotify?: (bell: HTMLButtonElement) => void
  /** The conversation's tasks (O6): the panel on its Tareas tab. */
  onOpenTasks?: () => void
  tasksButtonRef?: Ref<HTMLButtonElement>
}

/** The conversation's top: on a phone a way back to the list; then what this channel is. */
export function ChannelHeader({
  name,
  kind,
  topic,
  personAvatarUrl = null,
  personId = null,
  personUsername = null,
  personRemoved = false,
  memberCount,
  onOpenMembers,
  onOpenSettings,
  membersButtonRef,
  settingsButtonRef,
  notify,
  onOpenNotify,
  onOpenTasks,
  tasksButtonRef,
}: ChannelHeaderProps) {
  const t = useT()
  const locale = useLocale()
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-divider px-2 md:px-4">
      <IconLink icon={ArrowLeft} label={t('nav.backToList')} link={<Link to="/channels" />} className="md:hidden" />
      {kind === 'dm' ? (
        <Avatar name={name} src={personAvatarUrl} colorKey={personId} size="sm" decorative />
      ) : (
        <Icon icon={kind === 'private' ? Lock : Hash} size="sm" className="text-muted" label={kind === 'private' ? t('nav.private') : undefined} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 data-channel-heading tabIndex={-1} className="truncate text-body font-semibold outline-none">
          {name}
        </h1>
        {kind === 'dm' ? (
          personUsername || personRemoved ? (
            <p className="flex min-w-0 items-center gap-2 text-small text-muted">
              {personUsername ? <span className="truncate">@{personUsername}</span> : null}
              {personRemoved ? <Badge>{t('messages.former')}</Badge> : null}
            </p>
          ) : null
        ) : topic ? (
          <p className="truncate text-small text-muted">{topic}</p>
        ) : null}
      </div>
      {kind !== 'dm' && memberCount !== undefined ? (
        <Button
          ref={membersButtonRef}
          variant="ghost"
          size="sm"
          icon={Users}
          className="text-muted"
          // On a phone only the number shows, leaving the name its room; the name read is always whole.
          aria-label={t(`channel.members.${pluralForm(locale, memberCount)}`, { count: memberCount })}
          onClick={onOpenMembers}
        >
          <span className="tabular-nums md:hidden">{memberCount}</span>
          <span className="hidden md:inline">{t(`channel.members.${pluralForm(locale, memberCount)}`, { count: memberCount })}</span>
        </Button>
      ) : null}
      {onOpenTasks ? <IconButton ref={tasksButtonRef} icon={ListTodo} label={t('page.tasks')} size="sm" onClick={onOpenTasks} /> : null}
      {notify && onOpenNotify ? (
        <IconButton
          icon={notifyIcon[notify]}
          label={t('notify.button', { level: t(notifyLabel(notify)) })}
          size="sm"
          aria-haspopup="menu"
          onClick={(event) => onOpenNotify(event.currentTarget)}
        />
      ) : null}
      {kind !== 'dm' && onOpenSettings ? (
        <IconButton ref={settingsButtonRef} icon={Settings} label={t('channel.settings')} size="sm" onClick={onOpenSettings} />
      ) : null}
    </header>
  )
}
