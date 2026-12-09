import { describe, expect, it } from 'vitest'
import { baseState, isAppleMobile, type Environment } from './device.ts'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const ipadAsMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'

const env = (over: Partial<Environment> = {}): Environment => ({
  userAgent: chrome,
  maxTouchPoints: 0,
  standalone: false,
  hasServiceWorker: true,
  hasPush: true,
  hasNotification: true,
  hasVapidKey: true,
  ...over,
})

describe('which device is an iPhone or iPad', () => {
  it('knows an iPhone, and an iPad that calls itself a Mac by its touch screen', () => {
    expect(isAppleMobile(iphone, 5)).toBe(true)
    expect(isAppleMobile(ipadAsMac, 5)).toBe(true)
    expect(isAppleMobile(ipadAsMac, 0)).toBe(false)
    expect(isAppleMobile(chrome, 0)).toBe(false)
  })
})

describe('what Settings offers on this device', () => {
  it('an iPhone in Safari: install first, whatever the browser claims', () => {
    expect(baseState(env({ userAgent: iphone, maxTouchPoints: 5, hasPush: false, hasNotification: false }), null)).toBe('install')
  })
  it('the installed app on an iPhone can switch', () => {
    expect(baseState(env({ userAgent: iphone, maxTouchPoints: 5, standalone: true }), 'default')).toBe('ready')
  })
  it('no worker, no push, no notifications or no key: cannot', () => {
    for (const missing of ['hasServiceWorker', 'hasPush', 'hasNotification', 'hasVapidKey'] as const) {
      expect(baseState(env({ [missing]: false }), 'default')).toBe('unsupported')
    }
  })
  it('a refusal: how to allow it; otherwise a switch', () => {
    expect(baseState(env(), 'denied')).toBe('blocked')
    expect(baseState(env(), 'default')).toBe('ready')
    expect(baseState(env(), 'granted')).toBe('ready')
  })
})
