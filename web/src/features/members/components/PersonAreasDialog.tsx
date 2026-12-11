import { useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { Area } from '../api.ts'
import { AreaChecklist } from './AreaChecklist.tsx'

type PersonAreasDialogProps = {
  /** The person and the areas they are in now; null when closed. */
  person: { id: string; name: string; areaIds: string[] } | null
  areas: Area[]
  pending: boolean
  error: string | null
  onSave: (areaIds: string[]) => void
  onCancel: () => void
}

/** 036: tick the areas a person belongs to. */
export function PersonAreasDialog({ person, ...rest }: PersonAreasDialogProps) {
  return <PersonAreasDialogBody key={person?.id ?? 'closed'} person={person} {...rest} />
}

function PersonAreasDialogBody({ person, areas, pending, error, onSave, onCancel }: PersonAreasDialogProps) {
  const t = useT()
  const [checked, setChecked] = useState(person?.areaIds ?? [])
  const unchanged = person !== null && checked.length === person.areaIds.length && checked.every((id) => person.areaIds.includes(id))
  return (
    <Dialog
      open={person !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={person ? t('admin.setAreas.title', { name: person.name }) : ''}
      description={t('admin.setAreas.hint')}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button loading={pending} disabled={unchanged} onClick={() => onSave(checked)}>
            {t('admin.areas.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error ? <InlineAlert>{error}</InlineAlert> : null}
        {areas.length === 0 ? (
          <p className="text-body text-muted">{t('admin.areas.empty')}</p>
        ) : (
          <AreaChecklist label={t('admin.create.areas')} areas={areas} checked={checked} onChange={setChecked} disabled={pending} />
        )}
      </div>
    </Dialog>
  )
}
