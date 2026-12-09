import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LONG_PRESS_MS, useLongPress } from './use-long-press.ts'

function List({ onLongPress }: { onLongPress: (row: HTMLElement) => void }) {
  const handlers = useLongPress(onLongPress)
  return (
    <ul {...handlers}>
      <li data-message-id="m1">
        <span>hola</span>
      </li>
    </ul>
  )
}

const press = (target: Element, type: string, init: Partial<PointerEventInit> = {}) =>
  fireEvent(target, new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: 10, clientY: 10, ...init }))

beforeEach(() => {
  vi.useFakeTimers()
  // jsdom has no PointerEvent: a MouseEvent with a pointerType stands in.
  globalThis.PointerEvent ??= class extends MouseEvent {
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerType = init.pointerType ?? 'mouse'
    }
  } as unknown as typeof PointerEvent
})
afterEach(() => vi.useRealTimers())

describe('useLongPress', () => {
  it('a touch held still marks the row, and opens it when the finger lifts', () => {
    const onLongPress = vi.fn()
    const { getByText } = render(<List onLongPress={onLongPress} />)
    press(getByText('hola'), 'pointerdown')
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(onLongPress).not.toHaveBeenCalled()
    const row = getByText('hola').closest('li')!
    expect(row).toHaveAttribute('data-pressed')
    press(getByText('hola'), 'pointerup')
    expect(row).not.toHaveAttribute('data-pressed')
    expect(onLongPress).toHaveBeenCalledWith(expect.objectContaining({ dataset: expect.objectContaining({ messageId: 'm1' }) }))
  })
  it('the click that follows the release is swallowed (the menu would take it for a press outside)', () => {
    const onClick = vi.fn()
    window.addEventListener('click', onClick)
    const { getByText } = render(<List onLongPress={() => {}} />)
    press(getByText('hola'), 'pointerdown')
    vi.advanceTimersByTime(LONG_PRESS_MS)
    press(getByText('hola'), 'pointerup')
    fireEvent.click(getByText('hola'))
    expect(onClick).not.toHaveBeenCalled()
    fireEvent.click(getByText('hola'))
    expect(onClick).toHaveBeenCalledOnce()
    window.removeEventListener('click', onClick)
  })
  it('lifting early or moving (a scroll) cancels it', () => {
    const onLongPress = vi.fn()
    const { getByText } = render(<List onLongPress={onLongPress} />)
    press(getByText('hola'), 'pointerdown')
    press(getByText('hola'), 'pointerup')
    press(getByText('hola'), 'pointerdown')
    press(getByText('hola'), 'pointermove', { clientX: 10, clientY: 40 })
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(onLongPress).not.toHaveBeenCalled()
  })
  it('a mouse never long-presses', () => {
    const onLongPress = vi.fn()
    const { getByText } = render(<List onLongPress={onLongPress} />)
    press(getByText('hola'), 'pointerdown', { pointerType: 'mouse' })
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(onLongPress).not.toHaveBeenCalled()
  })
})
