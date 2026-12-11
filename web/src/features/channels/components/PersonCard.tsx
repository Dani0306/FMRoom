import { MessageSquare } from 'lucide-react'
import type { RefObject } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { useT } from '@/lib/i18n/index.ts'

export type CardPerson = { id: string; name: string; username: string | null; avatarUrl: string | null; removed: boolean; /** Their areas' names (036). */ areas: string[] }

type PersonCardProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  person: CardPerson
  /** "Enviar mensaje" is offered: an active person, or a conversation that already exists. */
  canMessage: boolean
  pending: boolean
  onMessage: () => void
  /** Where focus returns on closing: the name that opened it; `false` when going to the conversation. */
  returnFocus: RefObject<HTMLElement | null> | false
}

/** Who wrote this: their picture, name and username, and one action, a direct message. */
export function PersonCard({ open, onOpenChange, person, canMessage, pending, onMessage, returnFocus }: PersonCardProps) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={person.name}
      finalFocus={returnFocus}
      footer={
        canMessage ? (
          <Button icon={MessageSquare} loading={pending} onClick={onMessage}>
            {t('dm.message')}
          </Button>
        ) : null
      }
    >
      <div className="flex items-center gap-3">
        <Avatar name={person.name} src={person.avatarUrl} colorKey={person.id} size="lg" decorative />
        <div className="flex min-w-0 flex-col gap-1">
          {person.username ? <span className="truncate text-small text-muted">@{person.username}</span> : null}
          {person.removed ? <Badge className="self-start">{t('messages.former')}</Badge> : null}
        </div>
      </div>
      {person.areas.length > 0 ? (
        <ul aria-label={t('profile.areas')} className="flex flex-wrap gap-1.5">
          {person.areas.map((area) => (
            <li key={area} className="min-w-0 max-w-full">
              <Badge className="max-w-full truncate">{area}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {canMessage ? null : <p className="text-small text-muted">{t('dm.gone')}</p>}
    </Dialog>
  )
}
