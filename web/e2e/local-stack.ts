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

/** Waits for the invitation to arrive and returns its subject, text and link. */
export async function invitationTo(address: string, { count = 1 } = {}) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const messages = await emailsTo(address)
    if (messages.length >= count) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as {
        Subject: string
        HTML: string
        Text: string
      }
      const href = /href="([^"]*accept-invite[^"]*)"/.exec(message.HTML)?.[1]?.replaceAll('&amp;', '&')
      if (!href) throw new Error('no invitation link in the email')
      return { subject: message.Subject, text: message.Text, link: href, count: messages.length }
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`no email arrived for ${address}`)
}
