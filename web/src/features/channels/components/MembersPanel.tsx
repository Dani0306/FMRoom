import { LogOut, MoreHorizontal, UserPlus } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Menu, type MenuItem } from '@/components/ui/Menu.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { companyRoleLabel } from '@/lib/format.ts'
import { useT } from '@/lib/i18n/index.ts'
import type { ChannelRights, MemberRow } from '../members.ts'

type MembersPanelProps = {
  /** Already sorted. */
  members: MemberRow[]
  /** Nothing loaded yet: rows shaped like the list. */
  loading: boolean
  rights: ChannelRights
  busy: boolean
  onAddPeople: () => void
  /** "Enviar mensaje": a direct message with this member (M3). */
  onMessage: (member: MemberRow) => void
  onSetRole: (member: MemberRow, role: 'admin' | 'member') => void
  onRemove: (member: MemberRow) => void
  onLeave: () => void
}

/** Who is in the channel and what I may do about it. The database decides; this only offers. */
export function MembersPanel({ members, loading, rights, busy, onAddPeople, onMessage, onSetRole, onRemove, onLeave }: MembersPanelProps) {
  const t = useT()
  return (
    <div className="flex flex-col gap-4">
      {rights.canAdd ? (
        <Button variant="secondary" icon={UserPlus} className="self-start" onClick={onAddPeople}>
          {t('members.add')}
        </Button>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          {['w-28', 'w-20', 'w-32'].map((width) => (
            <div key={width} className="flex h-11 items-center gap-3">
              <Skeleton className="size-(--avatar-sm) rounded-full" />
              <Skeleton className={`h-3 ${width}`} />
            </div>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col">
          {members.map((member) => {
            // Everyone may write to another member; only those who manage change roles or remove.
            const items: MenuItem[] = member.isMe
              ? []
              : [
                  { label: t('dm.message'), onSelect: () => onMessage(member) },
                  // A channel's creator (A8) is neither made member nor removed by anyone else.
                  ...(rights.canManage && !member.creator
                    ? ([
                        'separator',
                        member.role === 'admin'
                          ? { label: t('admin.makeMember'), onSelect: () => onSetRole(member, 'member') }
                          : { label: t('admin.makeAdmin'), onSelect: () => onSetRole(member, 'admin') },
                        'separator',
                        { label: t('members.remove'), tone: 'danger', onSelect: () => onRemove(member) },
                      ] satisfies MenuItem[])
                    : []),
                ]
            return (
              <li key={member.id} className="flex min-h-12 items-center gap-3 py-1">
                <Avatar name={member.name} src={member.avatarUrl} colorKey={member.id} size="sm" decorative />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-medium">{member.name}</span>
                    {member.isMe ? <Badge>{t('admin.you')}</Badge> : null}
                    {member.role === 'admin' ? <Badge>{t(companyRoleLabel('admin'))}</Badge> : null}
                    {member.creator ? <Badge>{t('channel.creator')}</Badge> : null}
                  </div>
                  {member.username ? <span className="truncate text-small text-muted">@{member.username}</span> : null}
                  {member.areas ? <span className="truncate text-small text-muted">{member.areas}</span> : null}
                </div>
                {items.length > 0 ? (
                  <Menu trigger={<IconButton icon={MoreHorizontal} label={t('admin.actions', { name: member.name })} disabled={busy} />} items={items} />
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {rights.canLeave ? (
        <div className="flex flex-col gap-1.5 border-t border-divider pt-4">
          <Button variant="secondary" icon={LogOut} className="self-start" disabled={rights.lastAdmin || busy} onClick={onLeave}>
            {t('members.leave')}
          </Button>
          {rights.lastAdmin ? <p className="text-small text-muted">{t('members.lastAdmin')}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
