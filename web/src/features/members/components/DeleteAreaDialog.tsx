import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { pluralForm } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'

type DeleteAreaDialogProps = {
  /** The area being deleted and how many people have it; null when closed. */
  area: { name: string; count: number } | null
  pending: boolean
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

/** Asks once, saying how many people will lose the area (036). */
export function DeleteAreaDialog({ area, pending, error, onConfirm, onCancel }: DeleteAreaDialogProps) {
  const t = useT()
  const locale = useLocale()
  const body = !area
    ? ''
    : area.count === 0
      ? t('admin.areas.deleteBody.none')
      : t(`admin.areas.deleteBody.${pluralForm(locale, area.count)}`, { count: area.count })
  return (
    <Dialog
      open={area !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={area ? t('admin.areas.deleteTitle', { name: area.name }) : ''}
      description={body}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" loading={pending} onClick={onConfirm}>
            {area ? t('admin.areas.deleteConfirm', { name: area.name }) : ''}
          </Button>
        </>
      }
    >
      {error ? <InlineAlert>{error}</InlineAlert> : null}
    </Dialog>
  )
}
