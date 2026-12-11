import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { auth }, AUTH_STORAGE_KEY: 'fmroom-auth' }))
const {
  AuthFailed,
  authErrorKind,
  signIn,
  signOut,
  signOutRevoked,
  stateFromStorage,
  takeDeliberateSignOut,
} = await import('./api.ts')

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

describe('signIn: by username (032)', () => {
  it('signs in at the hidden address built from what was typed', async () => {
    auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: null })
    await signIn(' @Ana ', 'a-password')
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ana@users.fmroom.invalid', password: 'a-password' })
  })

  it('answers a name that can never be a username like a wrong pair, with no request', async () => {
    auth.signInWithPassword.mockClear()
    await expect(signIn('ana@fmroom.test', 'a-password')).rejects.toEqual(new AuthFailed('invalid'))
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })
})

describe('signing out, and why', () => {
  it('a plain Sign out is marked plain, this device only', async () => {
    auth.signOut.mockResolvedValue({ error: null })
    await signOut()
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
    expect(takeDeliberateSignOut()).toBe('plain')
    expect(takeDeliberateSignOut()).toBeNull()
  })

  it('a removal is marked removed, and several signals sign out once', async () => {
    auth.signOut.mockClear()
    let finish: () => void = () => {}
    auth.signOut.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve({ error: null }))))
    const first = signOutRevoked()
    const second = signOutRevoked()
    finish()
    await Promise.all([first, second])
    expect(auth.signOut).toHaveBeenCalledOnce()
    expect(takeDeliberateSignOut()).toBe('removed')
  })

  it('a reset by an admin is marked reset (032)', async () => {
    auth.signOut.mockResolvedValue({ error: null })
    await signOutRevoked('reset')
    expect(takeDeliberateSignOut()).toBe('reset')
  })
})
