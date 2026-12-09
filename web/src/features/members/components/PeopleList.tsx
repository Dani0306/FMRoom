import { MoreHorizontal } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Menu, type MenuItem } from '@/components/ui/Menu.tsx'
import { companyRoleLabel, profileStatusLabel } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import { actionsFor, personName, sortPeople, type PersonAction, type PersonRow } from '../people.ts'

const actionLabel = {
  makeAdmin: 'admin.makeAdmin',
  makeMember: 'admin.makeMember',
  sendAgain: 'admin.sendAgain',
  remove: 'admin.remove',
} as const

type PeopleListProps = {
  people: PersonRow[]
  meId: string
  onAction: (person: PersonRow, action: PersonAction) => void
}

/** Everyone in FMRoom, with their role and status, and a menu of what an admin can do. */
export function PeopleList({ people, meId, onAction }: PeopleListProps) {
  const t = useT()
  const locale = useLocale()
  return (
    <ul className="flex flex-col divide-y divide-divider">
      {sortPeople(people, locale).map((person) => {
        const name = personName(person)
        const actions = actionsFor(person, meId)
        const items: MenuItem[] = actions.flatMap((action): MenuItem[] => [
          ...(action === 'remove' ? (['separator'] as const) : []),
          {
            label: t(actionLabel[action]),
            tone: action === 'remove' ? 'danger' : undefined,
            onSelect: () => onAction(person, action),
          },
        ])
        return (
          <li key={person.id} className="flex min-h-14 items-center gap-3 py-2">
            <Avatar name={name} src={person.avatarUrl} size="md" decorative />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={person.status === 'removed' ? 'truncate text-muted' : 'truncate font-medium'}>{name}</span>
                {person.id === meId ? <Badge>{t('admin.you')}</Badge> : null}
                {person.role === 'admin' && person.status !== 'removed' ? <Badge>{t(companyRoleLabel('admin'))}</Badge> : null}
                {person.status !== 'active' ? (
                  <Badge tone={person.status === 'removed' ? 'danger' : 'neutral'}>{t(profileStatusLabel(person.status))}</Badge>
                ) : null}
              </div>
              {/* An invited person's name is already their email: say it once. */}
              {person.display_name ? (
                <span className="truncate text-small text-muted">
                  {person.username ? `@${person.username} · ` : ''}
                  {person.email}
                </span>
              ) : null}
            </div>
            {items.length > 0 ? (
              <Menu trigger={<IconButton icon={MoreHorizontal} label={t('admin.actions', { name })} />} items={items} />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
