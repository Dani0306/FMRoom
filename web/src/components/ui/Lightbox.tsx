import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { Download, X } from 'lucide-react'
import { useT } from '@/lib/i18n/index.ts'
import { IconButton } from './IconButton.tsx'
import { backdrop } from './overlay.ts'
import { Skeleton } from './Skeleton.tsx'

type LightboxProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The picture's address; null while it is being asked for (its box is kept meanwhile). */
  src: string | null
  /** What the picture is: read aloud, and the dialog's name. */
  alt: string
  /** Its stored size, so the box has its shape before the picture arrives. */
  width: number
  height: number
  /** Where focus goes on closing: an element, `false` to leave it, or a function asked then. */
  finalFocus?: BaseDialog.Popup.Props['finalFocus']
  /** 037: saves the file as it was sent (an original, byte for byte); no button without it. */
  onDownload?: () => void
}

/** A picture at full size over a dimmed page; Escape, ✕ or a press outside closes it. */
export function Lightbox({ open, onOpenChange, src, alt, width, height, finalFocus, onDownload }: LightboxProps) {
  const t = useT()
  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={backdrop} />
        <BaseDialog.Popup
          finalFocus={finalFocus}
          className="fixed inset-0 flex items-center justify-center p-4 outline-none transition-opacity duration-(--duration) ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 md:p-10"
          onClick={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false)
          }}
        >
          <BaseDialog.Title className="sr-only">{alt}</BaseDialog.Title>
          {/* Shaped like the picture from its stored size: nothing jumps when it arrives. */}
          <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${width}px)` }}>
            {src ? (
              <img src={src} alt={alt} className="size-full rounded-overlay object-contain" />
            ) : (
              <Skeleton className="size-full rounded-overlay" />
            )}
          </div>
          <div className="absolute top-3 right-3 flex gap-2">
            {onDownload ? <IconButton icon={Download} label={t('files.save')} variant="secondary" onClick={onDownload} /> : null}
            <BaseDialog.Close render={<IconButton icon={X} label={t('common.close')} variant="secondary" />} />
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
