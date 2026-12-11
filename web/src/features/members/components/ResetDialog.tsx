import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT } from '@/lib/i18n/index.ts'

type ResetDialogProps = {
  /** The person whose password is reset, by name; null when the dialog is closed. */
  name: string | null
  pending: boolean
  /** A message to show inside, already in the person's language. */
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

/** 032: asks once, naming the person and what happens: the starting password again, sessions ended. */
export function ResetDialog({ name, pending, error, onConfirm, onCancel }: ResetDialogProps) {
  const t = useT()
  return (
    <Dialog
      open={name !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={name ? t('admin.reset.title', { name }) : ''}
      description={t('admin.reset.body')}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button loading={pending} onClick={onConfirm}>
            {t('admin.reset.confirm')}
          </Button>
        </>
      }
    >
      {error ? <InlineAlert>{error}</InlineAlert> : null}
    </Dialog>
  )
}
