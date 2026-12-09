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

let deliberateSignOut = false

/**
 * Signs out of THIS device only. Supabase's default (`global`) would sign the person out
 * of every device they use. `local` removes the session here first, even offline.
 */
export async function signOut(): Promise<void> {
  // Marked so the SIGNED_OUT it causes goes to a plain /login, not "come back here after".
  deliberateSignOut = true
  await supabase.auth.signOut({ scope: 'local' })
}

/** Whether the SIGNED_OUT just heard came from this tab's own Sign out. Reading it clears it. */
export function takeDeliberateSignOut(): boolean {
  const value = deliberateSignOut
  deliberateSignOut = false
  return value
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
