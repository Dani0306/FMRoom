// 032: people sign in with their username. Supabase Auth signs in by email, so each account's
// Auth address is built from the username under `.invalid`, a name reserved so that no mail can
// ever be delivered there (RFC 2606). Never shown, never mailed. The browser builds the same
// address (web/src/features/auth/address.ts): keep the two in step.
export const SIGN_IN_DOMAIN = 'users.fmroom.invalid'
export const USERNAME = /^[a-z0-9._]{3,20}$/

export const signInAddress = (username: string) => `${username}@${SIGN_IN_DOMAIN}`
