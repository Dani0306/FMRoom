import { Copy, ListTodo, Pencil, Reply, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { Menu, type MenuItem, type MenuQuick } from '@/components/ui/Menu.tsx'
import { REACTION_GLYPHS, REACTION_ORDER, reactionNameKey } from '@/lib/format.ts'
import { useT } from '@/lib/i18n/index.ts'
import type { MessageAction } from './actions.ts'
import type { Message, Reaction } from './api.ts'
import { hasReacted } from './reactions.ts'

// A conversation's message actions: one menu for every message, placed against the "…" pressed
// or the row long-pressed, and the one question before deleting. Loaded the first time it is
// needed (and preloaded when the conversation is idle), so none of it is in the first screen.

type MessageActionsProps = {
  /** The message the menu is open for; null when closed. */
  message: Message | null
  anchor: HTMLElement | null
  actions: MessageAction[]
  onClose: () => void
  onReply: (message: Message) => void
  /** Crear tarea (O6): the conversation's Tareas, with the form filled from this message. */
  onTask: (message: Message) => void
  onCopy: (message: Message) => void
  onEdit: (message: Message) => void
  /** Called once the person confirmed. */
  onDelete: (message: Message) => void
  /** Me, to check my own reactions (M9). */
  myId: string | null
  /** The emoji row (M9); absent where I may not write. */
  onReact?: (message: Message, emoji: Reaction['emoji']) => void
}

export default function MessageActions({ message, anchor, actions, onClose, onReply, onTask, onCopy, onEdit, onDelete, myId, onReact }: MessageActionsProps) {
  const t = useT()
  // Kept here: the menu closes (and forgets its message) before the person answers.
  const [toDelete, setToDelete] = useState<Message | null>(null)
  // A choice that moves the focus itself (Editar: the composer) must not have it pulled back.
  const chose = useRef(false)
  const returnFocus = useRef<HTMLElement | null>(null)
  // What opened it last: the page forgets the anchor as the menu closes, before Base UI asks
  // where the focus goes.
  const opener = useRef<HTMLElement | null>(null)
  // Opened from code (a new anchor each time), Base UI never says "open": start each opening afresh.
  useEffect(() => {
    if (!anchor) return
    opener.current = anchor
    chose.current = false
  }, [anchor])

  /** Runs when an item is picked (never during render). */
  function pick(run: (message: Message) => void) {
    chose.current = true
    if (message) run(message)
  }
  function askToDelete(target: Message) {
    // The "…" that opened it gets the focus back if the person changes their mind.
    returnFocus.current = opener.current instanceof HTMLButtonElement ? opener.current : null
    setToDelete(target)
  }

  const byAction: Record<MessageAction, MenuItem> = {
    reply: { label: t('messages.reply'), icon: Reply, onSelect: () => pick(onReply) },
    task: { label: t('task.create'), icon: ListTodo, onSelect: () => pick(onTask) },
    copy: { label: t('messages.copy'), icon: Copy, onSelect: () => pick(onCopy) },
    edit: { label: t('messages.edit'), icon: Pencil, onSelect: () => pick(onEdit) },
    delete: { label: t('messages.delete'), icon: Trash2, tone: 'danger', onSelect: () => pick(askToDelete) },
  }
  const items = actions.flatMap((action, index): MenuItem[] =>
    action === 'delete' && index > 0 ? ['separator', byAction[action]] : [byAction[action]],
  )

  // The eight reactions first (M9), mine checked; picking one closes the menu.
  const quick: MenuQuick | undefined =
    message && onReact
      ? {
          label: t('reactions.row'),
          options: REACTION_ORDER.map((emoji) => ({
            value: emoji,
            glyph: REACTION_GLYPHS[emoji],
            label: t(reactionNameKey(emoji)),
            checked: hasReacted(message.reactions, emoji, myId),
          })),
          onToggle: (value) => pick((target) => onReact(target, value as Reaction['emoji'])),
        }
      : undefined

  return (
    <>
      <Menu
        open={message !== null && actions.length > 0}
        anchor={anchor}
        quick={quick}
        items={items}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
        // Opened from code, it has no trigger of its own to return to: the "…" that opened it
        // gets the focus back (a long-pressed row is not focusable; nothing to return to).
        finalFocus={() => (chose.current ? false : opener.current instanceof HTMLButtonElement ? opener.current : true)}
      />
      <Dialog
        open={toDelete !== null}
        onOpenChange={(open) => (open ? undefined : setToDelete(null))}
        title={t('messages.deleteTitle')}
        description={t('messages.deleteBody')}
        // Cancelled: back to the "…". Deleted: left alone, since the page focuses the heading and the
        // row (focusable since M5) must not take it back.
        finalFocus={() => returnFocus.current ?? false}
        footer={
          <>
            <Button variant="secondary" onClick={() => setToDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!toDelete) return
                // Deleted: the conversation's heading takes the focus, not the "…" that is gone.
                returnFocus.current = null
                setToDelete(null)
                onDelete(toDelete)
              }}
            >
              {t('messages.delete')}
            </Button>
          </>
        }
      />
    </>
  )
}
