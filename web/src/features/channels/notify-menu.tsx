import { useEffect, useRef } from 'react'
import { Menu } from '@/components/ui/Menu.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { notifyLabel } from '@/lib/format.ts'
import { useT } from '@/lib/i18n/index.ts'
import { useSetNotify, type NotifyLevel } from './mutations.ts'
import { notifyIcon } from './notify-icons.ts'

// A conversation's notification level (O3): opened from the header's bell, loaded on its first
// press, so neither the menu nor the write is in the first screen.

const levels: NotifyLevel[] = ['all', 'mentions', 'none']

type NotifyMenuProps = {
  channelId: string
  myId: string | null
  level: NotifyLevel
  /** The bell pressed; null when closed. */
  anchor: HTMLElement | null
  onClose: () => void
}

export default function NotifyMenu({ channelId, myId, level, anchor, onClose }: NotifyMenuProps) {
  const t = useT()
  const setNotify = useSetNotify(channelId, myId)
  // The page forgets the anchor as the menu closes, before Base UI asks where the focus goes.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (anchor) opener.current = anchor
  }, [anchor])

  return (
    <Menu
      open={anchor !== null}
      anchor={anchor}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      finalFocus={() => opener.current ?? true}
      choices={{
        label: t('notify.heading'),
        value: level,
        options: levels.map((value) => ({ value, label: t(notifyLabel(value)), icon: notifyIcon[value] })),
        onChange: (value) => {
          const next = value as NotifyLevel
          if (next === level) return
          setNotify.mutate(next, { onError: () => showToast({ title: t('notify.failed') }) })
        },
      }}
    />
  )
}
