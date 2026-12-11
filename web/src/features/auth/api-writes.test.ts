import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}))
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase.ts', () => ({ supabase: { auth, rpc } }))
const { changePassword, finishSetup, newPasswordErrorKind, NewPasswordFailed } = await import('./api-writes.ts')

beforeEach(() => vi.clearAllMocks())

describe('newPasswordErrorKind', () => {
  it.each([
    ['the same password (Auth)', new AuthApiError('same', 422, 'same_password'), 'same'],
    ['the given password unchanged (the database)', { code: 'P0001', hint: 'password_unchanged' }, 'same'],
    ['already active', { code: 'P0001', hint: 'not_invited' }, 'notInvited'],
    ['a weak password', new AuthApiError('weak', 422, 'weak_password'), 'weak'],
    ['no network', new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    ['anything else', new Error('boom'), 'unknown'],
  ])('%s', (_name, error, kind) => {
    expect(newPasswordErrorKind(error)).toBe(kind)
  })
})

describe('finishSetup', () => {
  it('sets the password, then asks the database to make me active', async () => {
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: null })
    rpc.mockResolvedValueOnce({ data: null, error: null })
    await finishSetup('my-own-password')
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'my-own-password' })
    expect(rpc).toHaveBeenCalledWith('finish_setup')
  })

  it('stops at a refused password, asking the database nothing', async () => {
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: new AuthApiError('same', 422, 'same_password') })
    await expect(finishSetup('the-given-one')).rejects.toEqual(new NewPasswordFailed('same'))
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('changePassword', () => {
  beforeEach(() => auth.getSession.mockResolvedValue({ data: { session: { user: { email: 'ana@users.fmroom.invalid' } } } }))

  it('checks the current one, sets the new one, then signs out the other devices only', async () => {
    auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: null })
    auth.updateUser.mockResolvedValueOnce({ data: {}, error: null })
    auth.signOut.mockResolvedValueOnce({ error: null })
    await changePassword('the-current', 'the-new-one')
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ana@users.fmroom.invalid', password: 'the-current' })
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'the-new-one' })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
  })

  it('refuses a wrong current password and changes nothing', async () => {
    auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: new AuthApiError('bad', 400, 'invalid_credentials') })
    await expect(changePassword('wrong', 'the-new-one')).rejects.toEqual(new NewPasswordFailed('wrongCurrent'))
    expect(auth.updateUser).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })
})
