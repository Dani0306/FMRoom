import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let deviceDark = false
const changeListeners = new Set<() => void>()

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('dark') && deviceDark
    },
    addEventListener: (_: string, listener: () => void) => changeListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => changeListeners.delete(listener),
  }))
})

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  deviceDark = false
  changeListeners.clear()
  vi.unstubAllGlobals()
  vi.resetModules()
})

const load = () => import('./theme.ts')

describe('theme', () => {
  it('follows the device when nothing is chosen', async () => {
    deviceDark = true
    const { watchDeviceTheme } = await load()
    watchDeviceTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('changes with the device while the choice is "device"', async () => {
    const { watchDeviceTheme } = await load()
    watchDeviceTheme()
    expect(document.documentElement.dataset.theme).toBe('light')

    deviceDark = true
    for (const listener of changeListeners) listener()

    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('keeps a chosen theme whatever the device does, and remembers it', async () => {
    const { setThemeChoice, watchDeviceTheme } = await load()
    watchDeviceTheme()
    setThemeChoice('dark')

    deviceDark = false
    for (const listener of changeListeners) listener()

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('fmroom:theme')).toBe('dark')
  })

  it('forgets the saved choice when set back to "device"', async () => {
    const { setThemeChoice } = await load()
    setThemeChoice('light')
    setThemeChoice('device')
    expect(localStorage.getItem('fmroom:theme')).toBeNull()
  })

  it('reads a saved choice on start, ignoring unknown values', async () => {
    localStorage.setItem('fmroom:theme', 'light')
    expect(await load().then((m) => m.resolveTheme('light'))).toBe('light')
    vi.resetModules()
    localStorage.setItem('fmroom:theme', 'sepia')
    deviceDark = true
    const { watchDeviceTheme } = await load()
    watchDeviceTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
