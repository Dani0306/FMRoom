import { Search } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { fold } from '../sidebar.ts'

export type Candidate = { id: string; name: string; username: string | null; avatarUrl: string | null }

type AddPeopleProps = {
  /** Active people not in the channel. */
  candidates: Candidate[]
  addingId: string | null
  onAdd: (candidate: Candidate) => void
  onDone: () => void
}

/** Find people and add them, one after another; "Listo" goes back to the list. */
export function AddPeople({ candidates, addingId, onAdd, onDone }: AddPeopleProps) {
  const t = useT()
  const [query, setQuery] = useState('')
  const wanted = fold(query.trim())
  const shown = wanted ? candidates.filter((person) => fold(`${person.name} ${person.username ?? ''}`).includes(wanted)) : candidates

  return (
    <div className="flex flex-col gap-4">
      <Input
        type="search"
        icon={Search}
        aria-label={t('members.filter')}
        placeholder={t('members.filter')}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length === 0 ? (
        <p className="text-small text-muted">{t(candidates.length === 0 ? 'members.noneToAdd' : 'nav.noMatch')}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((person) => (
            <li key={person.id} className="flex min-h-12 items-center gap-3 py-1">
              <Avatar name={person.name} src={person.avatarUrl} colorKey={person.id} size="sm" decorative />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{person.name}</span>
                {person.username ? <span className="truncate text-small text-muted">@{person.username}</span> : null}
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={addingId === person.id}
                disabled={addingId !== null && addingId !== person.id}
                aria-label={t('members.addNamed', { name: person.name })}
                onClick={() => onAdd(person)}
              >
                {t('members.addOne')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button className="self-end" onClick={onDone}>
        {t('members.done')}
      </Button>
    </div>
  )
}
