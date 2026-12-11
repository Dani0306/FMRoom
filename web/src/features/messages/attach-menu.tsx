import { FileUp, Images } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Menu } from '@/components/ui/Menu.tsx'
import { useT } from '@/lib/i18n/index.ts'

// 037: the paperclip's two ways to attach, loaded on its first press (Base UI's menu is not
// first-screen code). Each opens the device's own picker, from inside the press.

type AttachMenuProps = {
  /** The paperclip pressed; null when closed. */
  anchor: HTMLElement | null
  onClose: () => void
  /** "Foto o video": pictures redrawn smaller, videos as they are. */
  onMedia: () => void
  /** "Archivo · calidad original": every file byte for byte. */
  onOriginal: () => void
}

export default function AttachMenu({ anchor, onClose, onMedia, onOriginal }: AttachMenuProps) {
  const t = useT()
  // The composer forgets the anchor as the menu closes, before Base UI asks where the focus goes.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (anchor) opener.current = anchor
  }, [anchor])
  return (
    <Menu
      open={anchor !== null}
      anchor={anchor}
      align="start"
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      finalFocus={() => opener.current ?? true}
      items={[
        { label: t('attach.media'), hint: t('attach.mediaHint'), icon: Images, onSelect: onMedia },
        { label: t('attach.original'), hint: t('attach.originalHint'), icon: FileUp, onSelect: onOriginal },
      ]}
    />
  )
}
