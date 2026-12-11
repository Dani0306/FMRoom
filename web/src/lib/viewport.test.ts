import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHELL_ATTRIBUTE, trackVisualViewport, visibleHeight } from './viewport.ts'

class FakeViewport extends EventTarget {
  height = 844
  scale = 1
}

function fakeWindow(viewport: FakeViewport | null, scrollY = 0) {
  return {
    visualViewport: viewport,
    document,
    scrollY,
    scrollTo: vi.fn(),
  } as unknown as Window & { scrollTo: ReturnType<typeof vi.fn> }
}

const appHeight = () => document.documentElement.style.getPropertyValue('--app-height')

afterEach(() => {
  document.documentElement.style.removeProperty('--app-height')
  document.documentElement.removeAttribute(SHELL_ATTRIBUTE)
})

describe('visibleHeight', () => {
  it('is the visible height, unchanged by a pinch-zoom', () => {
    expect(visibleHeight({ height: 500.4, scale: 1 })).toBe(500)
    expect(visibleHeight({ height: 422, scale: 2 })).toBe(844)
  })
})

describe('trackVisualViewport', () => {
  it('sets the app height at once and follows the keyboard opening and closing', () => {
    const viewport = new FakeViewport()
    const stop = trackVisualViewport(fakeWindow(viewport))
    expect(appHeight()).toBe('844px')

    viewport.height = 508
    viewport.dispatchEvent(new Event('resize'))
    expect(appHeight()).toBe('508px')

    viewport.height = 844
    viewport.dispatchEvent(new Event('resize'))
    expect(appHeight()).toBe('844px')
    stop()
    expect(appHeight()).toBe('')
  })

  it('puts back a page iOS scrolled to show a field, in the app shell, but not while zoomed in', () => {
    document.documentElement.setAttribute(SHELL_ATTRIBUTE, '')
    const viewport = new FakeViewport()
    const win = fakeWindow(viewport, 120)
    trackVisualViewport(win)
    expect(win.scrollTo).toHaveBeenCalledWith(0, 0)

    win.scrollTo.mockClear()
    viewport.scale = 2
    viewport.dispatchEvent(new Event('scroll'))
    expect(win.scrollTo).not.toHaveBeenCalled()
  })

  it('lets an ordinary page (sign-in) scroll', () => {
    const win = fakeWindow(new FakeViewport(), 120)
    trackVisualViewport(win)
    expect(win.scrollTo).not.toHaveBeenCalled()
  })

  it('does nothing where there is no visual viewport', () => {
    trackVisualViewport(fakeWindow(null))
    expect(appHeight()).toBe('')
  })
})
