import { LoaderCircle, Search } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { fold } from '../sidebar.ts'
import type { Candidate } from './AddPeople.tsx'

type StartDmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every active person but me, already sorted. */
  people: Candidate[]
  /** The person whose conversation is being opened right now, if any. */
  pendingId: string | null
  onPick: (person: Candidate) => void
  /** Where focus returns on closing without a choice (the "+" that opened it); `false` once a
   *  person was chosen, since the conversation's heading takes it. */
  returnFocus: RefObject<HTMLElement | null> | false
}

/** "Nuevo mensaje directo": find a person by name or username; pressing them opens the conversation. */
export function StartDmDialog({ open, onOpenChange, people, pendingId, onPick, returnFocus }: StartDmDialogProps) {
  const t = useT()
  const [query, setQuery] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const wanted = fold(query.trim())
  const shown = wanted ? people.filter((person) => fold(`${person.name} ${person.username ?? ''}`).includes(wanted)) : people

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('dm.start')} initialFocus={field} finalFocus={returnFocus}>
      <Input
        ref={field}
        type="search"
        icon={Search}
        aria-label={t('dm.filter')}
        placeholder={t('dm.filter')}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length === 0 ? (
        <p className="text-small text-muted">{t(people.length === 0 ? 'dm.nobody' : 'nav.noMatch')}</p>
      ) : (
        <ul className="-mx-2 flex max-h-(--dialog-list-max-height) flex-col overflow-y-auto">
          {shown.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                aria-label={t('dm.startWith', { name: person.name })}
                aria-busy={pendingId === person.id || undefined}
                disabled={pendingId !== null}
                onClick={() => onPick(person)}
                className="flex min-h-12 w-full items-center gap-3 rounded-control px-2 py-1 text-left transition-colors duration-(--duration-fast) hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Avatar name={person.name} src={person.avatarUrl} colorKey={person.id} size="sm" decorative />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{person.name}</span>
                  {person.username ? <span className="truncate text-small text-muted">@{person.username}</span> : null}
                </span>
                {pendingId === person.id ? <Icon icon={LoaderCircle} size="sm" className="animate-spin text-muted" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
