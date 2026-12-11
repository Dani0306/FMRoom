import { useState, type RefObject } from 'react'
import { showToast } from '@/components/ui/toast-manager.ts'
import { avatarUrl, useDirectory } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'
import { PersonCard } from './components/PersonCard.tsx'
import { knownDm, openDmError, useOpenDm } from './mutations.ts'
import { useMyChannels } from './queries.ts'

// A person's card, opened from their name on a message; loaded on the first press (M3).
export default function PersonCardOpener({
  personId,
  open,
  onOpenChange,
  returnFocus,
}: {
  personId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const t = useT()
  const { data: directory } = useDirectory()
  const { data: channels } = useMyChannels()
  const dm = useOpenDm()
  const [leaving, setLeaving] = useState(false)
  const person = directory?.find((item) => item.id === personId)
  if (!person) return null

  const removed = person.status === 'removed'
  // A removed person's conversation stays readable; a new one is never started with them.
  const canMessage = person.status === 'active' || knownDm(channels, personId) !== null

  return (
    <PersonCard
      open={open}
      onOpenChange={onOpenChange}
      person={{ id: person.id, name: person.display_name ?? '', username: person.username, avatarUrl: avatarUrl(person.avatar_path), removed, areas: person.areas.map((area) => area.name) }}
      canMessage={canMessage}
      pending={dm.pendingId === personId}
      returnFocus={leaving ? false : returnFocus}
      onMessage={async () => {
        const error = await dm.open(personId, () => {
          setLeaving(true)
          onOpenChange(false)
        })
        if (error) showToast({ title: t(openDmError[error]), tone: 'danger' })
      }}
    />
  )
}
