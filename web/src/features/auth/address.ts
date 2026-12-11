import { USERNAME_RULE } from '@/lib/profile-rules.ts'

// 032: people sign in with their username. Supabase Auth signs in by email, so each account's
// Auth address is built from the username under `.invalid`, a name reserved so that no mail can
// ever be delivered there (RFC 2606). Never shown, never mailed. The Edge Functions build the same
// address (supabase/functions/_shared/accounts.ts): keep the two in step.
export const SIGN_IN_DOMAIN = 'users.fmroom.invalid'

/** The address to sign in with, from what was typed (`Ana`, `@ana`, ` ana `); null if it cannot be a username. */
export function signInAddress(typed: string): string | null {
  const username = typed.trim().toLowerCase().replace(/^@/, '')
  return USERNAME_RULE.test(username) ? `${username}@${SIGN_IN_DOMAIN}` : null
}

/** The username an address was built from, or null for any other address. */
export function usernameFromAddress(address: string | null | undefined): string | null {
  const suffix = `@${SIGN_IN_DOMAIN}`
  return address?.endsWith(suffix) ? address.slice(0, -suffix.length) : null
}
