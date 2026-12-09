import { describe, expect, it } from 'vitest'
import { safeRedirect } from './redirect.ts'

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
