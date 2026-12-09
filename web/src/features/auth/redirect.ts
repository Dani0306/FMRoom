import type { AuthChangeEvent } from '@supabase/supabase-js'
import type { AuthState, SignOutReason } from './api.ts'

const SIGN_IN_PAGES = ['/login', '/accept-invite', '/forgot-password', '/reset-password']

/**
 * The address to return to after signing in, if it is safe: a path inside this app.
 * Anything else (another site, `//host`, a sign-in page, garbage) becomes `/`, so a crafted
 * link cannot send someone elsewhere after they type their password.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  let path: string
  try {
    const url = new URL(value, 'http://app.invalid')
    if (url.origin !== 'http://app.invalid') return '/'
    path = url.pathname + url.search + url.hash
  } catch {
    return '/'
  }
  const pathname = path.split(/[?#]/)[0]!
  if (SIGN_IN_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`))) return '/'
  return path
}

/** What the app does after an auth event: go to sign-in (with why), re-run the guards, or nothing. */
export type AfterAuthEvent = 'removed' | 'plain' | 'recheck' | null

/**
 * The root route's answer to an auth event. A sign-out: this tab's own goes to a plain /login, a
 * removal to /login with its message, any other re-runs the guards (the page kept as `redirect`).
 * The first event a late listener hears is INITIAL_SESSION: if the session was refused for good
 * while the client started (its SIGNED_OUT came before anyone here listened) nothing is stored
 * anymore, so the guards run again too. Offline with an expired token the session stays stored,
 * and the app keeps showing the cache.
 */
export function afterAuthEvent(event: AuthChangeEvent, stored: AuthState, reason: SignOutReason | null): AfterAuthEvent {
  if (event === 'SIGNED_OUT') return reason ?? 'recheck'
  if (event === 'INITIAL_SESSION' && stored === 'signed-out') return 'recheck'
  return null
}
