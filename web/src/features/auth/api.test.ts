import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { auth }, AUTH_STORAGE_KEY: 'fmroom-auth' }))
const {
  acceptErrorKind,
  authErrorKind,
  newPasswordErrorKind,
  NewPasswordFailed,
  requestPasswordReset,
  setNewPassword,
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

describe('requestPasswordReset: one answer whether or not the email has an account', () => {
  it.each([
    ['sent', { error: null }, 'sent'],
    ['refused for another reason, still answered as sent', { error: new AuthApiError('nope', 400, 'validation_failed') }, 'sent'],
    ['too many requests', { error: new AuthApiError('slow down', 429, 'over_email_send_rate_limit') }, 'rateLimit'],
    ['no network', { error: new AuthRetryableFetchError('Failed to fetch', 0) }, 'network'],
  ])('%s', async (_name, answer, result) => {
    auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, ...answer })
    expect(await requestPasswordReset('someone@fmroom.test')).toBe(result)
  })
})

describe('newPasswordErrorKind', () => {
  it.each([
    ['the same password', new AuthApiError('same', 422, 'same_password'), 'same'],
    ['a weak password', new AuthApiError('weak', 422, 'weak_password'), 'weak'],
    ['no network', new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    ['anything else', new Error('boom'), 'unknown'],
  ])('%s', (_name, error, kind) => {
    expect(newPasswordErrorKind(error)).toBe(kind)
  })
})

describe('setNewPassword', () => {
  it('saves the password, then signs out the other devices only', async () => {
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: null })
    auth.signOut.mockResolvedValueOnce({ error: null })
    await setNewPassword('a-new-password')
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'a-new-password' })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
  })

  it('signs nobody out when the password is refused', async () => {
    auth.signOut.mockClear()
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: new AuthApiError('same', 422, 'same_password') })
    await expect(setNewPassword('the-old-one')).rejects.toEqual(new NewPasswordFailed('same'))
    expect(auth.signOut).not.toHaveBeenCalled()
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
})
