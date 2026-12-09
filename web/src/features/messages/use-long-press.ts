import { useRef, type PointerEvent } from 'react'

// A long press on a phone opens a message's actions (M4). One set of handlers on the list, not
// one per row: the row is found from where the finger is. Base UI's ContextMenu does the same,
// but would put its menu in the first screen and take over the desktop's right click.

export const LONG_PRESS_MS = 500
const MOVE_TOLERANCE_PX = 10

/** The row under a press: the nearest element carrying `data-message-id`. */
export function rowAt(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-message-id]') : null
}

export function useLongPress(onLongPress: (row: HTMLElement) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  // Android follows a long press with `contextmenu`; the press already opened ours.
  const fired = useRef(false)

  function cancel() {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      fired.current = false
      if (event.pointerType !== 'touch') return
      const row = rowAt(event.target)
      if (!row) return
      cancel()
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          press.current = null
          fired.current = true
          onLongPress(row)
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = press.current
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu(event: { preventDefault: () => void }) {
      if (fired.current) event.preventDefault()
    },
  }
}
