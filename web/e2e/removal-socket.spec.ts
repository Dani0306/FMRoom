import { createClient } from '@supabase/supabase-js'
import { expect, test } from './fixtures.ts'
import { API_URL, clientFor, createActivePerson, PUBLISHABLE_KEY, sessionFor, tokenFor } from './local-stack.ts'

// A6's bound for a socket a removed person keeps open on purpose (an honest app leaves within
// 2 s through access_revoked). Realtime checks access on join and when the socket sends a new
// token; a banned person cannot get one, so their socket lasts until its token expires: at most
// the token lifetime, 300 s. This waits that out, so it runs only with `npm run e2e:slow`.
test('@slow a removed person’s held socket stops receiving when their token expires', async () => {
  test.setTimeout(8 * 60_000)
  const removed = await createActivePerson('held')
  const talker = await createActivePerson('talker')

  // The removed person's raw client: their token only, never renewed (a tampered app).
  const session = await sessionFor(removed.email, removed.password)
  const claims = JSON.parse(Buffer.from(session.access_token!.split('.')[1]!, 'base64url').toString()) as { exp: number; iat: number; sub: string }
  expect(claims.exp - claims.iat).toBe(300)
  const held = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  await held.auth.setSession({ access_token: session.access_token!, refresh_token: session.refresh_token! })
  const received: number[] = []
  await new Promise<void>((resolve, reject) => {
    held
      .channel('directory', { config: { private: true } })
      .on('broadcast', { event: 'profile_changed' }, () => received.push(Date.now()))
      .subscribe((status) => (status === 'SUBSCRIBED' ? resolve() : status === 'CHANNEL_ERROR' ? reject(new Error(status)) : undefined))
  })

  // Remove them.
  const ana = await tokenFor('ana@users.fmroom.invalid')
  const removal = await fetch(`${API_URL}/functions/v1/remove-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: claims.sub }),
  })
  expect(removal.status).toBe(200)
  const removedAt = Date.now()

  // Someone else changes their name every 10 s until well past the token's expiry.
  const { client: talking, id: talkerId } = await clientFor(talker.email, talker.password)
  const expiresAt = claims.exp * 1000
  for (let i = 0; Date.now() < expiresAt + 40_000; i++) {
    await talking.from('profiles').update({ display_name: `Prueba ${i}` }).eq('id', talkerId)
    await new Promise((resolve) => setTimeout(resolve, 10_000))
  }

  const last = Math.max(...received)
  const heldFor = Math.round((last - removedAt) / 1000)
  // Printed into the test log, and written into AGENTS.md section 11.
  console.log(`events after removal: ${received.filter((t) => t > removedAt).length}; last one ${heldFor} s after removal; token expired ${Math.round((expiresAt - removedAt) / 1000)} s after removal`)
  expect(last).toBeLessThanOrEqual(expiresAt + 10_000)
  expect(received.filter((t) => t > expiresAt + 10_000)).toHaveLength(0)
  await held.removeAllChannels()
  await talking.auth.signOut({ scope: 'local' })
})
