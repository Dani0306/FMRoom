import { isAuthApiError, isAuthRetryableFetchError, type AuthChangeEvent } from '@supabase/supabase-js'
import { AUTH_STORAGE_KEY, supabase } from '@/lib/supabase.ts'

// The only auth file that talks to Supabase.

export type AuthErrorKind = 'invalid' | 'network' | 'rateLimit' | 'removed' | 'unknown'

/** One kind per thing the person can do something about. Never says which field was wrong. */
export function authErrorKind(error: unknown): AuthErrorKind {
  if (isAuthRetryableFetchError(error)) return 'network'
  if (isAuthApiError(error)) {
    if (error.code === 'invalid_credentials') return 'invalid'
    if (error.code === 'over_request_rate_limit' || error.status === 429) return 'rateLimit'
    if (error.code === 'user_banned') return 'removed'
  }
  return 'unknown'
}

export class AuthFailed extends Error {
  readonly kind: AuthErrorKind
  constructor(kind: AuthErrorKind) {
    super(`Sign-in failed: ${kind}`)
    this.kind = kind
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new AuthFailed(authErrorKind(error))
}

/** Why this tab is signing itself out: a plain Sign out, or access removed by an admin. */
export type SignOutReason = 'plain' | 'removed'
let pendingReason: SignOutReason | null = null

/**
 * Signs out of THIS device only. Supabase's default (`global`) would sign the person out
 * of every device they use. `local` removes the session here first, even offline.
 */
export async function signOut(): Promise<void> {
  // Marked so the SIGNED_OUT it causes goes to a plain /login, not "come back here after".
  pendingReason = 'plain'
  await supabase.auth.signOut({ scope: 'local' })
}

let revoking = false

/**
 * An admin removed this person (A6): leave at once and say why. The session is already gone on
 * the server, so Auth answers the sign-out with an error; supabase-js still removes it here,
 * SIGNED_OUT empties the cache, and the root route shows /login?reason=removed.
 * Several signals can arrive together (the event, the directory, a refetch): once is enough.
 */
export async function signOutRevoked(): Promise<void> {
  if (revoking) return
  revoking = true
  pendingReason = 'removed'
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } finally {
    revoking = false
  }
}

/** Why the SIGNED_OUT just heard happened in this tab, or null if not from here. Reading it clears it. */
export function takeDeliberateSignOut(): SignOutReason | null {
  const reason = pendingReason
  pendingReason = null
  return reason
}

export type AuthState = 'signed-in' | 'signed-out'

/**
 * Whether a stored value is a session supabase-js would use (the same three fields it checks).
 * An expired one still counts: supabase-js refreshes it in the background.
 */
export function stateFromStorage(raw: string | null): AuthState {
  if (!raw) return 'signed-out'
  try {
    const value: unknown = JSON.parse(raw)
    const valid =
      typeof value === 'object' && value !== null && 'access_token' in value && 'refresh_token' in value && 'expires_at' in value
    return valid ? 'signed-in' : 'signed-out'
  } catch {
    return 'signed-out'
  }
}

/**
 * Whether to let someone into the app, decided from this device alone and at once.
 * Asking the server (`getSession()`) would wait for a token refresh, which offline retries
 * for up to 30 seconds behind a blank screen. A stored session lets the person in with their
 * cached content; if the server later refuses it for good, supabase-js removes it and emits
 * SIGNED_OUT, and the root route re-runs the guard (they land on /login, their page kept).
 */
export function getAuthState(): AuthState {
  try {
    return stateFromStorage(localStorage.getItem(AUTH_STORAGE_KEY))
  } catch {
    return 'signed-out'
  }
}

/** The signed-in email, read from the stored session (no network, so it shows offline too). */
export function getSignedInEmail(): string | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? 'null')
    const email = (value as { user?: { email?: unknown } } | null)?.user?.email
    return typeof email === 'string' ? email : null
  } catch {
    return null
  }
}

export function onAuthEvent(listener: (event: AuthChangeEvent, email: string | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => listener(event, session?.user.email ?? null))
  return () => data.subscription.unsubscribe()
}

// --- Accepting an invitation (A3) ---

export type EmailLinkResult = 'ok' | 'invalid' | 'network'

/** Verifies an emailed link and signs the person in. Only on a press: scanners must not use it up. */
async function verifyEmailLink(tokenHash: string, type: 'invite' | 'recovery'): Promise<EmailLinkResult> {
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
  if (!error) return 'ok'
  return isAuthRetryableFetchError(error) ? 'network' : 'invalid'
}

export const verifyInvite = (tokenHash: string) => verifyEmailLink(tokenHash, 'invite')
export const verifyRecovery = (tokenHash: string) => verifyEmailLink(tokenHash, 'recovery')

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', { p_username: username })
  if (error) throw error
  return data
}

export type AcceptErrorKind = 'taken' | 'invalid' | 'weakPassword' | 'notInvited' | 'network' | 'unknown'

export class AcceptFailed extends Error {
  readonly kind: AcceptErrorKind
  constructor(kind: AcceptErrorKind) {
    super(`Accept failed: ${kind}`)
    this.kind = kind
  }
}

export function acceptErrorKind(error: { code?: string; hint?: string | null; message?: string } | unknown): AcceptErrorKind {
  if (isAuthRetryableFetchError(error)) return 'network'
  if (isAuthApiError(error)) return error.code === 'weak_password' ? 'weakPassword' : 'unknown'
  const e = error as { code?: string; hint?: string | null; message?: string }
  if (e.code === '23505') return 'taken'
  if (e.code === '23514') return 'invalid'
  if (e.code === 'P0001' && e.hint === 'not_invited') return 'notInvited'
  if (e.message?.includes('Failed to fetch')) return 'network'
  return 'unknown'
}

/**
 * Sets the password first, then activates the person with their username and name. If the
 * username was taken in between, they pick another; the password is already set.
 */
export async function acceptInvitation(values: { password: string; username: string; displayName: string }): Promise<void> {
  const { error: passwordError } = await supabase.auth.updateUser({ password: values.password })
  if (passwordError) throw new AcceptFailed(acceptErrorKind(passwordError))
  const { error } = await supabase.rpc('accept_invitation', {
    p_username: values.username,
    p_display_name: values.displayName,
  })
  if (error) throw new AcceptFailed(acceptErrorKind(error))
}

// --- Password recovery (A4) ---

export type RecoveryRequestResult = 'sent' | 'network' | 'rateLimit'

/**
 * Asks Auth to email a recovery link. Auth answers the same for a known and an unknown email,
 * so 'sent' says nothing about whether the account exists.
 */
export async function requestPasswordReset(email: string): Promise<RecoveryRequestResult> {
  const { error } = await supabase.auth.resetPasswordForEmail(email)
  if (!error) return 'sent'
  if (isAuthRetryableFetchError(error)) return 'network'
  if (isAuthApiError(error) && (error.status === 429 || error.code === 'over_email_send_rate_limit')) return 'rateLimit'
  // Any other refusal still answers like a success: the page never tells who has an account.
  return 'sent'
}

export type NewPasswordErrorKind = 'same' | 'weak' | 'network' | 'unknown'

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
  }
  return 'unknown'
}

/**
 * Sets the new password, then signs out every OTHER device: their refresh tokens are revoked,
 * so they cannot renew. (An access token already issued stays valid until it expires.)
 */
export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new NewPasswordFailed(newPasswordErrorKind(error))
  await supabase.auth.signOut({ scope: 'others' })
}
