import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase.ts'

// Auth writes made only after a press (032): the set-password page and Settings load them, never
// the app shell.

// --- Choosing my own password (032) ---

export type NewPasswordErrorKind = 'same' | 'weak' | 'wrongCurrent' | 'notInvited' | 'network' | 'unknown'

export class NewPasswordFailed extends Error {
  readonly kind: NewPasswordErrorKind
  constructor(kind: NewPasswordErrorKind) {
    super(`New password failed: ${kind}`)
    this.kind = kind
  }
}

export function newPasswordErrorKind(error: unknown): NewPasswordErrorKind {
  if (isAuthRetryableFetchError(error)) return 'network'
  if (isAuthApiError(error)) {
    if (error.code === 'same_password') return 'same'
    if (error.code === 'weak_password') return 'weak'
    return 'unknown'
  }
  const e = error as { code?: string; hint?: string | null; message?: string } | null
  if (e?.code === 'P0001' && e.hint === 'password_unchanged') return 'same'
  if (e?.code === 'P0001' && e.hint === 'not_invited') return 'notInvited'
  if (e?.message?.includes('Failed to fetch')) return 'network'
  return 'unknown'
}

/**
 * The first sign-in, or the first after an admin's reset: the person replaces the password they
 * were given, then the database makes them active, but only once that password really changed
 * (finish_setup compares it with the one the admin set). Auth refuses the same password itself.
 */
export async function finishSetup(password: string): Promise<void> {
  const { error: passwordError } = await supabase.auth.updateUser({ password })
  if (passwordError) throw new NewPasswordFailed(newPasswordErrorKind(passwordError))
  const { error } = await supabase.rpc('finish_setup')
  if (error) throw new NewPasswordFailed(newPasswordErrorKind(error))
}

/**
 * Settings' "Change password": the current one is checked by signing in with it again (Auth asks
 * nothing on its own here), then the new one is set and every OTHER device is signed out (their
 * refresh tokens are revoked; an access token already issued lasts until it expires).
 */
export async function changePassword(current: string, next: string): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const email = data.session?.user.email
  if (!email) throw new NewPasswordFailed('unknown')
  const { error: checkError } = await supabase.auth.signInWithPassword({ email, password: current })
  if (checkError) {
    throw new NewPasswordFailed(isAuthRetryableFetchError(checkError) ? 'network' : checkError.code === 'invalid_credentials' ? 'wrongCurrent' : 'unknown')
  }
  const { error } = await supabase.auth.updateUser({ password: next })
  if (error) throw new NewPasswordFailed(newPasswordErrorKind(error))
  await supabase.auth.signOut({ scope: 'others' })
}
