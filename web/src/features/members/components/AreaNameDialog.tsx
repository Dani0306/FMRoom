import { Tag } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { AreaErrorKind } from '../api-writes.ts'
import { AREA_NAME_MAX, areaErrorKey, cleanAreaName } from '../areas.ts'

type AreaNameDialogProps = {
  /** Closed: null. A new area: `{ name: '' }`. A rename: the area's current name. */
  area: { name: string; renaming: boolean } | null
  /** Resolves with the kind of failure, or null once saved. */
  onSave: (name: string) => Promise<AreaErrorKind | null>
  onCancel: () => void
}

/** 036: a new area, or a new name for one. A taken name is told under the field. */
export function AreaNameDialog({ area, ...rest }: AreaNameDialogProps) {
  // Each opening starts from the area's current name.
  return <AreaNameDialogBody key={area ? `${area.renaming}-${area.name}` : 'closed'} area={area} {...rest} />
}

function AreaNameDialogBody({ area, onSave, onCancel }: AreaNameDialogProps) {
  const t = useT()
  const [name, setName] = useState(area?.name ?? '')
  const [error, setError] = useState<AreaErrorKind | null>(null)
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const unchanged = area?.renaming === true && cleanAreaName(name) === area.name

  async function save() {
    const clean = cleanAreaName(name)
    if (!clean) {
      setError('invalid')
      inputRef.current?.focus()
      return
    }
    setPending(true)
    const result = await onSave(clean)
    setPending(false)
    setError(result)
    if (result) inputRef.current?.focus()
  }

  const fieldError = error === 'taken' || error === 'invalid' ? t(areaErrorKey[error]) : undefined

  return (
    <Dialog
      open={area !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={area?.renaming ? t('admin.areas.renameTitle', { name: area.name }) : t('admin.areas.new')}
      initialFocus={inputRef}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="area-name" loading={pending} disabled={unchanged}>
            {area?.renaming ? t('admin.areas.save') : t('admin.areas.create')}
          </Button>
        </>
      }
    >
      <form
        id="area-name"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!pending) void save()
        }}
      >
        {error && !fieldError ? <InlineAlert>{t(areaErrorKey[error])}</InlineAlert> : null}
        <Field label={t('admin.areas.name')} error={fieldError}>
          <Input
            ref={inputRef}
            icon={Tag}
            name="area-name"
            autoComplete="off"
            maxLength={AREA_NAME_MAX}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
          />
        </Field>
      </form>
    </Dialog>
  )
}
