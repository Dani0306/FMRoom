import { useEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT } from '@/lib/i18n/index.ts'

export type AvatarError = 'unreadable' | 'network' | 'failed'

const errorKey = {
  unreadable: 'settings.photo.unreadable',
  network: 'auth.error.network',
  failed: 'settings.photo.failed',
} as const

type AvatarPickerProps = {
  name: string
  /** My id: my color behind the initials (035). */
  colorKey: string
  src: string | null
  /** A picture is being processed, uploaded or removed. */
  busy: boolean
  error: AvatarError | null
  onPick: (file: File) => void
  onRemove: () => void
}

/**
 * The picture and its two actions. A chosen picture shows at once from the device while it is
 * processed and uploaded; the stored copy replaces it when it is saved.
 */
export function AvatarPicker({ name, colorKey, src, busy, error, onPick, onRemove }: AvatarPickerProps) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const changeRef = useRef<HTMLButtonElement>(null)
  const removing = useRef(false)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  // Remove disappears once the picture is gone: keep the focus on the page, not on <body>.
  useEffect(() => {
    if (!src && removing.current) {
      removing.current = false
      changeRef.current?.focus()
    }
  }, [src])

  // A pressed button disabled while it works can leave the focus on <body>: bring it back.
  const wasBusy = useRef(busy)
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) changeRef.current?.focus()
    wasBusy.current = busy
  }, [busy])

  const shown = busy && preview ? preview : src

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <Avatar name={name} src={shown} colorKey={colorKey} size="lg" />
        <div className="flex flex-wrap gap-2">
          <Button ref={changeRef} variant="secondary" loading={busy} onClick={() => inputRef.current?.click()}>
            {t('settings.photo.change')}
          </Button>
          {src && !busy ? (
            <Button
              variant="ghost"
              onClick={() => {
                removing.current = true
                onRemove()
              }}
            >
              {t('settings.photo.remove')}
            </Button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : null)
            onPick(file)
          }}
        />
      </div>
      {error ? <InlineAlert>{t(errorKey[error])}</InlineAlert> : null}
    </div>
  )
}
