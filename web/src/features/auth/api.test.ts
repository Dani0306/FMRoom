import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase.ts', () => ({ supabase: {}, AUTH_STORAGE_KEY: 'fmroom-auth' }))
const { acceptErrorKind, authErrorKind, stateFromStorage } = await import('./api.ts')

const stored = (fields: Record<string, unknown>) => JSON.stringify(fields)

describe('authErrorKind', () => {
  it.each([
    ['a wrong pair', new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'), 'invalid'],
    ['too many attempts', new AuthApiError('Too many', 429, 'over_request_rate_limit'), 'rateLimit'],
    ['a 429 without a code', new AuthApiError('Too many', 429, undefined), 'rateLimit'],
    ['a removed person', new AuthApiError('User is banned', 400, 'user_banned'), 'removed'],
    ['no network', new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    ['anything else', new Error('boom'), 'unknown'],
  ])('%s', (_name, error, kind) => {
    expect(authErrorKind(error)).toBe(kind)
  })
})

describe('stateFromStorage: who gets into the app, decided on the device', () => {
  const inAnHour = Math.floor(Date.now() / 1000) + 3600
  const anHourAgo = Math.floor(Date.now() / 1000) - 3600

  it('lets in a person with a stored session', () => {
    expect(stateFromStorage(stored({ access_token: 'a', refresh_token: 'r', expires_at: inAnHour }))).toBe('signed-in')
  })

  it('lets in a person whose token expired (refreshed in the background, or offline)', () => {
    expect(stateFromStorage(stored({ access_token: 'a', refresh_token: 'r', expires_at: anHourAgo }))).toBe('signed-in')
  })

  it('keeps out a person with nothing stored', () => {
    expect(stateFromStorage(null)).toBe('signed-out')
  })

  it('keeps out a stored value supabase-js would not use', () => {
    expect(stateFromStorage(stored({ access_token: 'a' }))).toBe('signed-out')
    expect(stateFromStorage('not json')).toBe('signed-out')
    expect(stateFromStorage('null')).toBe('signed-out')
  })
})

describe('acceptErrorKind', () => {
  it.each([
    ['a taken username (unique violation)', { code: '23505' }, 'taken'],
    ['a malformed username or name (check violation)', { code: '23514' }, 'invalid'],
    ['no pending invitation', { code: 'P0001', hint: 'not_invited' }, 'notInvited'],
    ['a weak password', new AuthApiError('weak', 422, 'weak_password'), 'weakPassword'],
    ['no network', new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    ['anything else', { code: 'XX000' }, 'unknown'],
  ])('%s', (_name, error, kind) => {
    expect(acceptErrorKind(error)).toBe(kind)
  })
})
