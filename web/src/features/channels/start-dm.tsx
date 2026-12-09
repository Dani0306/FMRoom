import { useState, type RefObject } from 'react'
import { showToast } from '@/components/ui/toast-manager.ts'
import { avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { Candidate } from './components/AddPeople.tsx'
import { StartDmDialog } from './components/StartDmDialog.tsx'
import { openDmError, useOpenDm } from './mutations.ts'

// "Nuevo mensaje directo" with its data, loaded only when the "+" is first pressed (the app shell
// imports it lazily, so the dialog and the write stay out of the first screen).

export default function StartDm({
  open,
  onOpenChange,
  returnFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const t = useT()
  const locale = useLocale()
  const { data: directory } = useDirectory()
  const { data: me } = useMyProfile()
  const dm = useOpenDm()
  const [leaving, setLeaving] = useState(false)

  const people: Candidate[] = (directory ?? [])
    .filter((person) => person.status === 'active' && person.id !== me?.id)
    .map((person) => ({ id: person.id, name: person.display_name ?? '', username: person.username, avatarUrl: avatarUrl(person.avatar_path) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))

  return (
    <StartDmDialog
      open={open}
      onOpenChange={onOpenChange}
      people={people}
      pendingId={dm.pendingId}
      returnFocus={leaving ? false : returnFocus}
      onPick={async (person) => {
        const error = await dm.open(person.id, () => {
          setLeaving(true)
          onOpenChange(false)
        })
        if (error) showToast({ title: t(openDmError[error]), tone: 'danger' })
      }}
    />
  )
}
