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

/**
 * Lifting the finger after a long press makes the browser fire a click on the row, which the menu
 * just opened would take for a press outside it and close at once. That one click is swallowed,
 * at the window, before anything else hears it (or forgotten after a moment if none comes).
 */
function swallowNextClick() {
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
    stop()
  }
  const stop = () => {
    window.removeEventListener('click', swallow, true)
    clearTimeout(timer)
  }
  window.addEventListener('click', swallow, true)
  const timer = setTimeout(stop, 1500)
}

export function useLongPress(onLongPress: (row: HTMLElement) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; row: HTMLElement } | null>(null)
  // Held long enough: the row is marked, and the actions open when the finger lifts. Opening while
  // the finger is still down made the menu take the release for a press outside it and close.
  const armed = useRef<HTMLElement | null>(null)
  // Android follows a long press with `contextmenu`; ours is already on its way.
  const fired = useRef(false)

  function cancel() {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
    armed.current?.removeAttribute('data-pressed')
    armed.current = null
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
        row,
        timer: setTimeout(() => {
          armed.current = row
          row.setAttribute('data-pressed', '')
          fired.current = true
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = press.current
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE_PX) cancel()
    },
    onPointerUp() {
      const row = armed.current
      cancel()
      if (!row) return
      swallowNextClick()
      onLongPress(row)
    },
    onPointerCancel: cancel,
    onContextMenu(event: { preventDefault: () => void }) {
      if (fired.current) event.preventDefault()
    },
  }
}
