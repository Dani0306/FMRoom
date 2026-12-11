import type { WebSocketRoute } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { createActivePerson, freshChannel, sendMessages } from './local-stack.ts'

// Definition of done 18 (P3): after five minutes offline, a device shows every message it missed,
// in order, with no duplicates. Five and a half minutes, past the 5-minute access token (A6), so
// coming back also means renewing the session before the refetch can read anything. The live
// socket is cut too: Chrome's offline mode alone can leave an open WebSocket connected, and then
// the messages would arrive live instead of through the refetch this checks.

test('DoD 18: after five minutes offline, every missed message appears once, in order @slow', async ({ browser }) => {
  test.setTimeout(9 * 60_000)
  const [ana, beto] = await Promise.all([createActivePerson('off5a'), createActivePerson('off5b')])
  const { id } = await freshChannel(ana, 'public', [beto])
  await sendMessages(ana, id, ['Antes de irte'])

  const context = await browser.newContext()
  const page = await context.newPage()
  let offline = false
  const sockets: WebSocketRoute[] = []
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    if (offline) return socket.close() // no connection while offline
    socket.connectToServer()
    sockets.push(socket)
  })
  const listening = joinedTopic(page, `realtime:channel:${id}`)
  await signInWith(page, { ...beto, next: `/c/${id}` })
  await listening
  const log = page.getByRole('log')
  await expect(log.getByText('Antes de irte')).toBeVisible()

  // Offline: no request, no socket.
  offline = true
  await context.setOffline(true)
  for (const socket of sockets.splice(0)) await socket.close()
  await expect(page.getByText('Sin conexión')).toBeVisible()

  // Ana writes five messages over five and a half minutes.
  const missed = Array.from({ length: 5 }, (_, index) => `Mientras no estabas ${index + 1}`)
  for (const text of missed) {
    await sendMessages(ana, id, [text])
    await page.waitForTimeout(66_000)
  }
  await expect(log.getByText('Mientras no estabas 1')).toHaveCount(0)

  // Back online: the session renews, then the conversation is asked for again at once. The
  // renewal itself waits out supabase-js's minute-long cooldown after the renewals that failed
  // offline (auth-js REFRESH_FAILURE_COOLDOWN_MS); what the app controls is what follows it.
  const renewed = page.waitForResponse((response) => response.url().includes('/auth/v1/token?grant_type=refresh_token') && response.ok(), { timeout: 90_000 })
  offline = false
  await context.setOffline(false)
  await expect(page.getByText('Sin conexión')).toHaveCount(0, { timeout: 15_000 })
  await renewed
  const renewedAt = Date.now()
  await expect(log.getByText('Mientras no estabas 5')).toBeVisible({ timeout: 5_000 })
  console.log(`DoD 18: the missed messages on screen ${Date.now() - renewedAt} ms after the session renewed`)
  const shown = await log.getByRole('listitem').filter({ hasText: /Mientras no estabas \d/ }).allTextContents()
  const order = shown.map((text) => /Mientras no estabas (\d)/.exec(text)![1])
  expect(order).toEqual(['1', '2', '3', '4', '5'])
  // And live again: a new message arrives without a reload, once realtime-js's own retries rejoin
  // the topics with the renewed token (about 20 s after the renewal, measured locally in P3).
  const sentAt = Date.now()
  await sendMessages(ana, id, ['Ya de vuelta'])
  await expect(log.getByText('Ya de vuelta')).toBeVisible({ timeout: 60_000 })
  console.log(`DoD 18: live again, a new message on screen ${Date.now() - sentAt} ms after it was sent`)
})
