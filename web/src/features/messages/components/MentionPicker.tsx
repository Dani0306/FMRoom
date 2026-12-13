import { Avatar } from '@/components/ui/Avatar.tsx'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { EVERYONE_ID, optionId, type Mentionable } from '../mentions.ts'
import { Users } from 'lucide-react'
import { Icon } from '@/components/ui/Icon.tsx'

type MentionPickerProps = {
  /** The listbox's id: the field points at it (`aria-controls`) and at its active option. */
  id: string
  people: Mentionable[]
  active: number
  onPick: (person: Mentionable) => void
  onHover: (index: number) => void
}

/**
 * The people an `@` can mention (O2), above the field. The focus stays in the field: ↑ ↓ move,
 * Enter or Tab choose, Escape closes; a press chooses (without taking the focus away first).
 * Loaded with the first `@` of a conversation.
 */
export default function MentionPicker({ id, people, active, onPick, onHover }: MentionPickerProps) {
  const t = useT()
  return (
    // The combobox pattern: the field keeps the focus and handles the keys; options are pointed at
    // (`aria-activedescendant`), never focused.
    <div
      id={id}
      role="listbox"
      aria-label={t('mentions.list')}
      tabIndex={-1}
      // Reached by a screen reader: Enter chooses the active person, as it does in the field.
      onKeyDown={(event) => {
        const person = people[active]
        if (event.key === 'Enter' && person) {
          event.preventDefault()
          onPick(person)
        }
      }}
      // A press chooses; it never takes the focus from the field first.
      onPointerDown={(event) => event.preventDefault()}
      onClick={(event) => {
        const index = Number((event.target as HTMLElement).closest<HTMLElement>('[data-index]')?.dataset.index)
        const person = people[index]
        if (person) onPick(person)
      }}
      className="absolute inset-x-3 bottom-full z-10 mb-1 flex max-h-(--dialog-list-max-height) max-w-(--file-card-width) flex-col overflow-y-auto rounded-overlay border border-divider bg-surface-raised p-1 shadow-overlay"
    >
      {people.map((person, index) => (
        <div
          key={person.id}
          id={optionId(id, index)}
          role="option"
          tabIndex={-1}
          aria-selected={index === active}
          data-index={index}
          onPointerEnter={() => onHover(index)}
          className={cx('flex min-h-11 cursor-default items-center gap-3 rounded-control px-2', index === active && 'bg-surface-hover')}
        >
          {person.id === EVERYONE_ID ? (
            <span className="flex size-(--avatar-xs) shrink-0 items-center justify-center rounded-full bg-surface-selected text-text">
              <Icon icon={Users} size="sm" />
            </span>
          ) : (
            <Avatar name={person.name} src={person.avatarUrl} colorKey={person.id} size="xs" decorative />
          )}
          <span className="truncate text-small font-medium text-text">{person.name}</span>
          <span className="truncate text-small text-muted">@{person.username}</span>
        </div>
      ))}
    </div>
  )
}
