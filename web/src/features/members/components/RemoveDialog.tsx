import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT } from '@/lib/i18n/index.ts'

type RemoveDialogProps = {
  /** The person being removed, by name; null when the dialog is closed. */
  name: string | null
  pending: boolean
  /** A message to show inside, already in the person's language. */
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

/** Asks once, naming the person and what happens to them. */
export function RemoveDialog({ name, pending, error, onConfirm, onCancel }: RemoveDialogProps) {
  const t = useT()
  return (
    <Dialog
      open={name !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={name ? t('admin.remove.title', { name }) : ''}
      description={t('admin.remove.body')}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" loading={pending} onClick={onConfirm}>
            {name ? t('admin.remove.confirm', { name }) : ''}
          </Button>
        </>
      }
    >
      {error ? <InlineAlert>{error}</InlineAlert> : null}
    </Dialog>
  )
}
