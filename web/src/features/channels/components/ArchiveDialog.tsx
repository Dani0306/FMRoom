import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { useT } from '@/lib/i18n/index.ts'

/** Asks once before archiving, naming the channel and what happens. */
export function ArchiveDialog({ name, open, pending, onConfirm, onCancel }: { name: string; open: boolean; pending: boolean; onConfirm: () => void; onCancel: () => void }) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel()
      }}
      title={t('channel.archive.title', { name })}
      description={t('channel.archive.body')}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" loading={pending} onClick={onConfirm}>
            {t('channel.archive.confirm')}
          </Button>
        </>
      }
    />
  )
}
