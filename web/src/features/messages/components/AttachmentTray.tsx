import { AlertCircle, FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { cx } from '@/lib/cx.ts'
import { formatSize } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { Upload } from '../attachments/use-attachments.ts'

type AttachmentTrayProps = {
  uploads: Upload[]
  onRemove: (id: string) => void
  onRetry: (id: string) => void
}

/**
 * The files attached to the message being written (M6), above the field: each with its own
 * progress, a ✕, and Reintentar when it failed. Loaded with the first file attached.
 */
export function AttachmentTray({ uploads, onRemove, onRetry }: AttachmentTrayProps) {
  const t = useT()
  const locale = useLocale()
  return (
    <ul aria-label={t('attach.list')} className="flex max-h-(--composer-max-height) flex-col gap-1 overflow-y-auto">
      {uploads.map((upload) => (
        <li key={upload.id} className="flex min-h-12 items-center gap-3 rounded-control bg-surface-soft py-1 ps-1 pe-1">
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface">
            {upload.preview ? <img src={upload.preview} alt="" className="size-full object-cover" /> : <Icon icon={FileText} className="text-muted" />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate text-small text-text">{upload.name}</span>
            {upload.status === 'failed' ? (
              <span className="flex items-center gap-1 text-caption text-danger">
                <Icon icon={AlertCircle} size="sm" />
                {t('attach.failed')}
              </span>
            ) : upload.status === 'uploading' ? (
              <div
                role="progressbar"
                aria-label={t('attach.progress', { name: upload.name })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(upload.progress * 100)}
                className="h-1 w-full overflow-hidden rounded-full bg-divider"
              >
                <div
                  className="h-full origin-left bg-action transition-transform duration-(--duration-fast) motion-reduce:transition-none"
                  style={{ transform: `scaleX(${upload.progress})` }}
                />
              </div>
            ) : (
              <span className="text-caption text-muted">{formatSize(upload.size, locale)}</span>
            )}
          </div>
          {upload.status === 'failed' ? (
            <Button size="sm" variant="secondary" onClick={() => onRetry(upload.id)}>
              {t('attach.retry')}
            </Button>
          ) : null}
          <IconButton icon={X} size="sm" label={t('attach.remove', { name: upload.name })} className={cx(upload.status === 'failed' && 'text-muted')} onClick={() => onRemove(upload.id)} />
        </li>
      ))}
    </ul>
  )
}
