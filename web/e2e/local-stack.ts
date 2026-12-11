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
/** Web Push's public key (O4): the one send-push signs with must match it. */
export const VAPID_PUBLIC_KEY = required('VITE_VAPID_PUBLIC_KEY')
const MAILPIT = 'http://127.0.0.1:54324'

/**
 * The local default password every new or reset account starts with (032), an invented one in
 * the git-ignored supabase/functions/.env, where create-member and update-member read it.
 */
export const DEFAULT_PASSWORD = (() => {
  const line = readFileSync(new URL('../../supabase/functions/.env', import.meta.url), 'utf8')
    .split('\n')
    .find((entry) => entry.startsWith('DEFAULT_PASSWORD='))
  if (!line) throw new Error('DEFAULT_PASSWORD is missing from supabase/functions/.env')
  return line.slice('DEFAULT_PASSWORD='.length).trim()
})()

/** Auth's hidden address for a username (032), as the app builds it. */
export const signInAddress = (username: string) => `${username}@users.fmroom.invalid`

/** A fresh invented username for this run (3–20 of a-z 0-9 . _). */
export function freshUsername(prefix = 'p') {
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}`.slice(0, 20)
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

/** How many emails the local mail catcher holds: FMRoom sends none (032). */
export async function mailCount(): Promise<number> {
  const response = await fetch(`${MAILPIT}/api/v1/messages?limit=1`)
  return ((await response.json()) as { messages_count?: number; total: number }).total
}

/** Ana creates a person through create-member (032): invited, on the default password. */
export async function createInvitedPerson(prefix = 'p', role: 'member' | 'admin' = 'member') {
  const username = freshUsername(prefix)
  // Unique, so a person can be told apart on /admin among everyone earlier runs left behind.
  const displayName = `Prueba ${username.slice(username.indexOf('_') + 1)}`
  const ana = await tokenFor('ana@users.fmroom.invalid')
  const response = await fetch(`${API_URL}/functions/v1/create-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, display_name: displayName, role }),
  })
  if (!response.ok) throw new Error(`create-member failed: ${response.status}`)
  const { id } = (await response.json()) as { id: string }
  return { email: signInAddress(username), password: DEFAULT_PASSWORD, username, displayName, id }
}

/**
 * A fresh active person, made through the real path over the API: Ana creates them, they sign
 * in with the default password, choose their own and finish setting up. Tests that change a
 * password use one of these, so the seeded people's passwords never change.
 */
export async function createActivePerson(prefix = 'person') {
  const person = await createInvitedPerson(prefix.replace(/[^a-z0-9._]/g, '').slice(0, 8) || 'p')
  const password = `pw-${Math.random().toString(36).slice(2, 12)}`
  const token = await tokenFor(person.email, DEFAULT_PASSWORD)
  const asThem = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const setPassword = await fetch(`${API_URL}/auth/v1/user`, { method: 'PUT', headers: asThem, body: JSON.stringify({ password }) })
  if (!setPassword.ok) throw new Error(`setting the password failed: ${setPassword.status}`)
  const finish = await fetch(`${API_URL}/rest/v1/rpc/finish_setup`, { method: 'POST', headers: asThem, body: '{}' })
  if (!finish.ok) throw new Error(`finishing failed: ${finish.status}`)
  return { ...person, password }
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

/** A person created but not set up yet: signed in with the default password, not active. */
export async function invitedSession() {
  const person = await createInvitedPerson('invited')
  const session = await sessionFor(person.email, person.password)
  if (!session.access_token || !session.refresh_token) throw new Error('the new person could not sign in')
  return { email: person.email, accessToken: session.access_token, refreshToken: session.refresh_token }
}

/** The public address of a stored picture. */
export const avatarAddress = (path: string) => `${API_URL}/storage/v1/object/public/avatars/${path}`

/** Auth headers for the REST API as one person. */
export async function headersFor(person: { email: string; password: string }) {
  const token = await tokenFor(person.email, person.password)
  return { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

/** A fresh channel made as the app makes it (its own id, no RETURNING), with people added. */
export async function freshChannel(creator: { email: string; password: string }, kind: 'public' | 'private', add: { id: string }[] = []) {
  const headers = await headersFor(creator)
  const id = crypto.randomUUID()
  const name = `Prueba ${id.slice(0, 6)}`
  const made = await fetch(`${API_URL}/rest/v1/channels`, { method: 'POST', headers, body: JSON.stringify({ id, kind, name }) })
  if (made.status !== 201) throw new Error(`channel not made: ${made.status}`)
  for (const person of add) {
    const added = await fetch(`${API_URL}/rest/v1/channel_members`, { method: 'POST', headers, body: JSON.stringify({ channel_id: id, user_id: person.id }) })
    if (added.status !== 201) throw new Error(`member not added: ${added.status}`)
  }
  return { id, name }
}

/**
 * Sends messages as one person through send_message(), in order, and returns their ids. With
 * `replyEvery: n`, every nth message answers the one before it (M5).
 */
export async function sendMessages(
  person: { email: string; password: string },
  channelId: string,
  bodies: string[],
  { replyEvery = 0, replyTo = null }: { replyEvery?: number; replyTo?: string | null } = {},
): Promise<string[]> {
  const headers = await headersFor(person)
  const ids: string[] = []
  // One at a time, each awaited, so their times keep the order of `bodies`.
  for (const [index, body] of bodies.entries()) {
    const id = crypto.randomUUID()
    const answers = replyEvery > 0 && index % replyEvery === replyEvery - 1 && index > 0 ? ids[index - 1] : replyTo
    const sent = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_id: id, p_channel_id: channelId, p_body: body, ...(answers ? { p_reply_to_id: answers } : {}) }),
    })
    if (!sent.ok) throw new Error(`not sent: ${sent.status}`)
    ids.push(id)
  }
  return ids
}

/** How many stored messages of a channel have exactly this body, read as a member. */
export async function countMessages(person: { email: string; password: string }, channelId: string, body: string) {
  const headers = await headersFor(person)
  const rows = (await (
    await fetch(`${API_URL}/rest/v1/messages?select=id&channel_id=eq.${channelId}&body=eq.${encodeURIComponent(body)}`, { headers })
  ).json()) as unknown[]
  return rows.length
}

/** The direct message between two people, through open_dm() as the first (M3). */
export async function openDmFor(person: { email: string; password: string }, otherId: string): Promise<string> {
  const response = await fetch(`${API_URL}/rest/v1/rpc/open_dm`, { method: 'POST', headers: await headersFor(person), body: JSON.stringify({ p_user_id: otherId }) })
  if (!response.ok) throw new Error(`open_dm failed: ${response.status}`)
  return (await response.json()) as string
}

/** Removes a person from FMRoom as Ana, through remove-member. */
export async function removePerson(id: string) {
  const response = await fetch(`${API_URL}/functions/v1/remove-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await tokenFor('ana@users.fmroom.invalid')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: id }),
  })
  if (response.status !== 200) throw new Error(`remove-member failed: ${response.status}`)
}

/** A query to the local database, as its owner, through the container (local stack only). */
export async function sql(query: string): Promise<string> {
  const { execFileSync } = await import('node:child_process')
  return execFileSync('docker', ['exec', 'supabase_db_fmroom', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAc', query], { encoding: 'utf8' }).trim()
}

/** A plain PNG of the given size, made here: tests never use a real picture. */
export async function pngBuffer(width: number, height: number): Promise<Buffer> {
  const zlib = await import('node:zlib')
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // truecolour
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) row.set([(x * 7) % 256, 90, 200], 1 + x * 3)
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** Uploads a file as a person into the attachments bucket, as the app does for small files. */
export async function uploadAs(person: { email: string; password: string }, path: string, body: Buffer, type: string) {
  const { Authorization } = await headersFor(person)
  const response = await fetch(`${API_URL}/storage/v1/object/attachments/${path}`, {
    method: 'POST',
    headers: { Authorization, apikey: PUBLISHABLE_KEY, 'Content-Type': type, 'x-upsert': 'false' },
    body: new Uint8Array(body),
  })
  if (!response.ok) throw new Error(`upload refused: ${response.status}`)
}

/** Sends a message with a picture (its small copy too) as the app would, and returns their ids. */
export async function sendPicture(person: { email: string; password: string }, channelId: string, body: string, size = { width: 1200, height: 800 }) {
  const messageId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const path = `${channelId}/${messageId}/${id}.png`
  const thumb = `${channelId}/${messageId}/${id}-thumb.png`
  await uploadAs(person, path, await pngBuffer(size.width, size.height), 'image/png')
  await uploadAs(person, thumb, await pngBuffer(Math.round(size.width / 4), Math.round(size.height / 4)), 'image/png')
  const sent = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({
      p_id: messageId,
      p_channel_id: channelId,
      p_body: body,
      p_attachments: [{ id, kind: 'image', storage_path: path, thumb_path: thumb, file_name: 'imagen.png', mime_type: 'image/png', width: size.width, height: size.height }],
    }),
  })
  if (!sent.ok) throw new Error(`not sent: ${sent.status}`)
  return { messageId, path, thumb }
}

/** A video sent through the API (037): for the list's layout only; its poster is a picture, its bytes are not video. */
export async function sendVideo(person: { email: string; password: string }, channelId: string, size = { width: 1080, height: 1920 }) {
  const messageId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const path = `${channelId}/${messageId}/${id}.mp4`
  const thumb = `${channelId}/${messageId}/${id}-thumb.png`
  await uploadAs(person, path, Buffer.alloc(2048), 'video/mp4')
  await uploadAs(person, thumb, await pngBuffer(Math.round(size.width / 6), Math.round(size.height / 6)), 'image/png')
  const sent = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({
      p_id: messageId,
      p_channel_id: channelId,
      p_body: '',
      p_attachments: [{ id, kind: 'video', storage_path: path, thumb_path: thumb, file_name: 'video.mp4', mime_type: 'video/mp4', width: size.width, height: size.height, duration_ms: 42000 }],
    }),
  })
  if (!sent.ok) throw new Error(`not sent: ${sent.status}`)
  return { messageId, path, thumb }
}

/** A voice note sent through the API (M7): for the list's layout only, its bytes are not audio. */
export async function sendVoiceNote(person: { email: string; password: string }, channelId: string, durationMs = 7000) {
  const messageId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const path = `${channelId}/${messageId}/${id}.m4a`
  await uploadAs(person, path, Buffer.alloc(2048, 1), 'audio/mp4')
  const sent = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({
      p_id: messageId,
      p_channel_id: channelId,
      p_body: '',
      p_attachments: [
        { id, kind: 'voice', storage_path: path, file_name: 'nota-de-voz.m4a', mime_type: 'audio/mp4', duration_ms: durationMs, waveform: Array.from({ length: 48 }, (_, index) => 10 + ((index * 17) % 90)) },
      ],
    }),
  })
  if (!sent.ok) throw new Error(`not sent: ${sent.status}`)
  return { messageId, path }
}
