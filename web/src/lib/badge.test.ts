import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

describe('setBadge', () => {
  it('shows the total, clears at 0, and asks again only when it changes', async () => {
    vi.resetModules()
    const setAppBadge = vi.fn(async () => {})
    const clearAppBadge = vi.fn(async () => {})
    vi.stubGlobal('navigator', { setAppBadge, clearAppBadge })
    const { setBadge } = await import('./badge.ts')
    setBadge(3)
    setBadge(3)
    setBadge(0)
    expect(setAppBadge).toHaveBeenCalledOnce()
    expect(setAppBadge).toHaveBeenCalledWith(3)
    expect(clearAppBadge).toHaveBeenCalledOnce()
  })
  it('where the device has no badge, nothing happens', async () => {
    vi.resetModules()
    vi.stubGlobal('navigator', {})
    const { setBadge } = await import('./badge.ts')
    expect(() => setBadge(4)).not.toThrow()
  })
})
