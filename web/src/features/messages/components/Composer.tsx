import { SendHorizontal } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { fieldBase } from '@/components/ui/Input.tsx'
import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { useMediaQuery } from '@/lib/use-media-query.ts'

type ComposerProps = {
  channelName: string
  /** A direct message: "Escribe a Beto", not "Escribe en Beto". */
  toPerson?: boolean
  /** What was typed here before and not sent (the parent keys this by channel). */
  initialDraft: string
  onDraftChange: (text: string) => void
  onSend: (body: string) => void
}

/**
 * Where a message is written. Grows to six lines, then scrolls. With a keyboard, Enter sends and
 * Shift+Enter breaks the line; on a phone Enter breaks the line and the button sends.
 */
export function Composer({ channelName, toPerson = false, initialDraft, onDraftChange, onSend }: ComposerProps) {
  const t = useT()
  const [text, setText] = useState(initialDraft)
  const field = useRef<HTMLTextAreaElement>(null)
  const phone = useMediaQuery('(pointer: coarse)')

  // Fit the text: measured, because `field-sizing: content` is not in every browser yet.
  useLayoutEffect(() => {
    const element = field.current
    if (!element) return
    element.style.height = 'auto'
    // scrollHeight leaves the border out; without it the field always overflows by 2 px.
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`
  }, [text])

  function change(next: string) {
    setText(next)
    onDraftChange(next)
  }

  function send() {
    const body = text.replace(/\s+$/, '')
    if (!body.trim()) return
    onSend(body)
    change('')
    field.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Not while an input method is composing (Japanese, accents on some keyboards).
    if (event.key === 'Enter' && !event.shiftKey && !phone && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send()
    }
  }

  return (
    <form
      className="flex shrink-0 items-end gap-2 border-t border-divider bg-surface px-3 py-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        send()
      }}
    >
      <textarea
        ref={field}
        rows={1}
        aria-label={t('composer.label')}
        placeholder={t(toPerson ? 'composer.placeholderDm' : 'composer.placeholder', { name: channelName })}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={onKeyDown}
        className={cx(fieldBase, 'max-h-(--composer-max-height) min-h-(--control-height) flex-1 resize-none overflow-y-auto py-2.5')}
      />
      <IconButton type="submit" icon={SendHorizontal} label={t('composer.send')} variant="primary" disabled={!text.trim()} />
    </form>
  )
}
