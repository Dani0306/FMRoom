import { readFileSync } from 'node:fs'

// The local stack's address and publishable key, from web/.env.local (written in S2).
const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => line.includes('='))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]),
)
function required(name: string): string {
  const value = env[name]
  if (!value) throw new Error(`${name} is missing from web/.env.local`)
  return value
}
export const API_URL = required('VITE_SUPABASE_URL')
export const PUBLISHABLE_KEY = required('VITE_SUPABASE_PUBLISHABLE_KEY')
const MAILPIT = 'http://127.0.0.1:54324'

/** A fresh invented address for this run. */
export function freshEmail(prefix = 'e2e') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@fmroom.test`
}

/** A seeded person's access token, through Auth's password grant. */
export async function tokenFor(email: string, password = 'fmroom-local'): Promise<string> {
  const response = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = (await response.json()) as { access_token?: string }
  if (!body.access_token) throw new Error(`no token for ${email}`)
  return body.access_token
}

type MailpitSummary = { ID: string; Subject: string }

/** Every email Mailpit holds for this address, newest first. */
export async function emailsTo(address: string): Promise<MailpitSummary[]> {
  const response = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)
  return ((await response.json()) as { messages: MailpitSummary[] }).messages
}

/** Waits for the newest email holding a link to `path` and returns its subject, text and link. */
export async function emailLinkTo(address: string, path: string, { count = 1 } = {}) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const messages = await emailsTo(address)
    if (messages.length >= count) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as {
        Subject: string
        HTML: string
        Text: string
      }
      const href = new RegExp(`href="([^"]*${path}[^"]*)"`).exec(message.HTML)?.[1]?.replaceAll('&amp;', '&')
      if (!href) throw new Error(`no ${path} link in the newest email`)
      return { subject: message.Subject, text: message.Text, link: href, count: messages.length }
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`no email arrived for ${address}`)
}

/** Waits for the invitation to arrive and returns its subject, text and link. */
export const invitationTo = (address: string, options?: { count?: number }) => emailLinkTo(address, 'accept-invite', options)

/**
 * A fresh active person, made through the real invitation path over the API: Ana invites,
 * the emailed link is verified, a password is set, the invitation accepted. Tests that change
 * a password use one of these, so the seeded people's passwords never change.
 */
export async function createActivePerson(prefix = 'person') {
  const email = freshEmail(prefix)
  const password = `pw-${Math.random().toString(36).slice(2, 12)}`
  const ana = await tokenFor('ana@fmroom.test')
  const invite = await fetch(`${API_URL}/functions/v1/invite-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, role: 'member' }),
  })
  if (!invite.ok) throw new Error(`invite failed: ${invite.status}`)

  const tokenHash = new URL((await invitationTo(email)).link).searchParams.get('token_hash')
  const verified = (await (
    await fetch(`${API_URL}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'invite', token_hash: tokenHash }),
    })
  ).json()) as { access_token?: string }
  const token = verified.access_token
  if (!token) throw new Error('the invitation link did not verify')
  const asThem = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const setPassword = await fetch(`${API_URL}/auth/v1/user`, { method: 'PUT', headers: asThem, body: JSON.stringify({ password }) })
  if (!setPassword.ok) throw new Error(`setting the password failed: ${setPassword.status}`)
  const username = `p_${Math.random().toString(36).slice(2, 12)}`
  // Unique, so a person can be told apart on /admin among everyone earlier runs left behind.
  const displayName = `Prueba ${username.slice(2)}`
  const accept = await fetch(`${API_URL}/rest/v1/rpc/accept_invitation`, {
    method: 'POST',
    headers: asThem,
    body: JSON.stringify({ p_username: username, p_display_name: displayName }),
  })
  if (!accept.ok) throw new Error(`accepting failed: ${accept.status}`)
  const id = (JSON.parse(atob(token.split('.')[1]!)) as { sub: string }).sub
  return { email, password, username, displayName, id }
}

/** A password sign-in through Auth's API: the session another device would hold. */
export async function sessionFor(email: string, password: string) {
  const response = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return { status: response.status, ...((await response.json()) as { access_token?: string; refresh_token?: string }) }
}

/** Asks Auth to renew a session, as a device does when its access token runs out. */
export async function refresh(refreshToken: string) {
  const response = await fetch(`${API_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
  return response.status
}

/** A signed-in supabase-js client for a test, holding its session in memory only. */
export async function clientFor(email: string, password: string) {
  const { createClient } = await import('@supabase/supabase-js')
  const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.user) throw new Error(`could not sign in ${email}`)
  return { client, id: data.user.id }
}

/** An invited person who opened their link but has not accepted: signed in, not active. */
export async function invitedSession() {
  const email = freshEmail('invited')
  const ana = await tokenFor('ana@fmroom.test')
  const invite = await fetch(`${API_URL}/functions/v1/invite-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, role: 'member' }),
  })
  if (!invite.ok) throw new Error(`invite failed: ${invite.status}`)
  const tokenHash = new URL((await invitationTo(email)).link).searchParams.get('token_hash')
  const verified = (await (
    await fetch(`${API_URL}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'invite', token_hash: tokenHash }),
    })
  ).json()) as { access_token?: string; refresh_token?: string }
  if (!verified.access_token || !verified.refresh_token) throw new Error('the invitation link did not verify')
  return { email, accessToken: verified.access_token, refreshToken: verified.refresh_token }
}

/** The public address of a stored picture. */
export const avatarAddress = (path: string) => `${API_URL}/storage/v1/object/public/avatars/${path}`
