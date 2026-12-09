import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ noteFocus: vi.fn(async () => {}), clearFocus: vi.fn(async () => {}) }))
vi.mock('./api.ts', () => api)
const { useReportFocus } = await import('./focus.ts')

let focused = true
beforeEach(() => {
  focused = true
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('telling the server which conversation is in focus', () => {
  it('notes it at once, every 30 s while in focus, clears it on blur and notes it again on focus', () => {
    renderHook(() => useReportFocus('general', 'ana', true))
    expect(api.noteFocus).toHaveBeenCalledWith('ana', 'general')
    vi.advanceTimersByTime(30_000)
    expect(api.noteFocus).toHaveBeenCalledTimes(2)
    focused = false
    window.dispatchEvent(new Event('blur'))
    expect(api.clearFocus).toHaveBeenCalledWith('ana', 'general')
    vi.advanceTimersByTime(30_000)
    expect(api.noteFocus).toHaveBeenCalledTimes(2)
    focused = true
    window.dispatchEvent(new Event('focus'))
    expect(api.noteFocus).toHaveBeenCalledTimes(3)
  })

  it('clears it on leaving the conversation', () => {
    const { unmount } = renderHook(() => useReportFocus('general', 'ana', true))
    unmount()
    expect(api.clearFocus).toHaveBeenCalledWith('ana', 'general')
  })

  it('notes nothing for an unfocused window, an archived channel or no one signed in', () => {
    focused = false
    renderHook(() => useReportFocus('general', 'ana', true))
    renderHook(() => useReportFocus('general', 'ana', false))
    renderHook(() => useReportFocus('general', null, true))
    expect(api.noteFocus).not.toHaveBeenCalled()
  })
})
