import { Check, Pencil, Reply, SendHorizontal, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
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
  /**
   * Editing one of my messages (M4): `initialDraft` is its text, the button saves, and Escape or
   * Cancelar gives up. The parent keys the composer by what it edits, so leaving brings the draft back.
   */
  editing?: boolean
  onCancelEdit?: () => void
  /** Answering a message (M5): its author and text, on one line above the field. */
  replyingTo?: { id: string; name: string; body: string } | null
  onCancelReply?: () => void
}

/**
 * Where a message is written. Grows to six lines, then scrolls. With a keyboard, Enter sends and
 * Shift+Enter breaks the line; on a phone Enter breaks the line and the button sends.
 */
export function Composer({
  channelName,
  toPerson = false,
  initialDraft,
  onDraftChange,
  onSend,
  editing = false,
  onCancelEdit,
  replyingTo = null,
  onCancelReply,
}: ComposerProps) {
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

  // Editing starts here: the field has the message, the caret at its end.
  useEffect(() => {
    const element = field.current
    if (!editing || !element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [editing])

  // Answering starts here: the field takes the focus, the draft stays.
  const replyingId = replyingTo?.id ?? null
  useEffect(() => {
    if (replyingId) field.current?.focus()
  }, [replyingId])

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
    } else if (event.key === 'Escape' && editing) {
      event.preventDefault()
      onCancelEdit?.()
    } else if (event.key === 'Escape' && replyingTo) {
      event.preventDefault()
      onCancelReply?.()
    }
  }

  return (
    <form
      className="flex shrink-0 flex-col gap-1.5 border-t border-divider bg-surface px-3 py-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        send()
      }}
    >
      {editing ? (
        <div className="flex items-center gap-2 text-small text-muted">
          <Icon icon={Pencil} size="sm" />
          <span className="flex-1">{t('composer.editing')}</span>
          <Button variant="ghost" size="sm" onClick={onCancelEdit}>
            {t('common.cancel')}
          </Button>
        </div>
      ) : replyingTo ? (
        <div className="flex min-w-0 items-center gap-2 text-small text-muted">
          <Icon icon={Reply} size="sm" />
          <p className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-text">{t('composer.replyingTo', { name: replyingTo.name })}</span> {replyingTo.body}
          </p>
          <IconButton icon={X} label={t('composer.cancelReply')} size="sm" onClick={onCancelReply} />
        </div>
      ) : null}
      <div className="flex items-end gap-2">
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
        <IconButton
          type="submit"
          icon={editing ? Check : SendHorizontal}
          label={t(editing ? 'composer.save' : 'composer.send')}
          variant="primary"
          disabled={!text.trim()}
        />
      </div>
    </form>
  )
}
