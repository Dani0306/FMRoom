import { describe, expect, it } from 'vitest'
import { afterAuthEvent, safeRedirect } from './redirect.ts'

describe('safeRedirect', () => {
  it.each([
    ['/c/abc', '/c/abc'],
    ['/browse?q=mix#top', '/browse?q=mix#top'],
    ['/', '/'],
  ])('keeps a path inside the app: %s', (input, expected) => {
    expect(safeRedirect(input)).toBe(expected)
  })

  it.each([
    ['another site', 'https://evil.test/'],
    ['a protocol-relative address', '//evil.test/c/abc'],
    ['a backslash trick', '/\\evil.test'],
    ['a javascript: address', 'javascript:alert(1)'],
    ['a relative path', 'c/abc'],
    ['the sign-in page itself', '/login?redirect=/c/abc'],
    ['another sign-in page', '/reset-password'],
    ['nothing', undefined],
    ['not a string', 42],
    ['an empty string', ''],
  ])('turns %s into /', (_name, input) => {
    expect(safeRedirect(input)).toBe('/')
  })
})

describe('afterAuthEvent', () => {
  it('a sign-out: by its reason, or re-runs the guards when it came from elsewhere', () => {
    expect(afterAuthEvent('SIGNED_OUT', 'signed-out', 'plain')).toBe('plain')
    expect(afterAuthEvent('SIGNED_OUT', 'signed-out', 'removed')).toBe('removed')
    expect(afterAuthEvent('SIGNED_OUT', 'signed-out', null)).toBe('recheck')
  })
  it('a session refused while starting: heard as INITIAL_SESSION with nothing stored', () => {
    expect(afterAuthEvent('INITIAL_SESSION', 'signed-out', null)).toBe('recheck')
  })
  it('offline with an expired token the session is still stored: nothing changes', () => {
    expect(afterAuthEvent('INITIAL_SESSION', 'signed-in', null)).toBeNull()
    expect(afterAuthEvent('TOKEN_REFRESHED', 'signed-in', null)).toBeNull()
    expect(afterAuthEvent('SIGNED_IN', 'signed-in', null)).toBeNull()
  })
})
