import { expect, test } from './fixtures.ts'
import { CHANNELS, signIn } from './helpers.ts'

// O4, against the built worker: a push delivered through the browser's own debugging protocol
// (ServiceWorker.deliverPushMessage, no push service) shows its notification; the worker's
// message to an open app opens the conversation. Pressing a real notification is by hand.

type Shown = { title: string; body: string; tag: string; data: { url: string; channelId: string | null } }

test('a push shows its notification, one per conversation; the open app goes to the conversation it names', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await signIn(page, { who: 'beto', next: '/browse' })
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

  const cdp = await context.newCDPSession(page)
  const registration = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const ours = registrations.find((item) => item.scopeURL.startsWith('http://localhost:4173') && !item.isDeleted)
      if (ours) resolve(ours.registrationId)
    })
  })
  await cdp.send('ServiceWorker.enable')
  const registrationId = await registration
  const shown = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, data: n.data })),
    ) as Promise<Shown[]>

  const general = CHANNELS.general
  const push = (data: unknown) => cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: JSON.stringify(data) })
  await push({ title: 'Ana en #general', body: '@beto mira esto', channel_id: general, tag: general })
  await expect.poll(shown).toEqual([{ title: 'Ana en #general', body: '@beto mira esto', tag: general, data: { url: `/c/${general}`, channelId: general } }])
  // A newer message in the same conversation takes its place.
  await push({ title: 'Ana en #general', body: '¿la viste?', channel_id: general, tag: general })
  await expect.poll(async () => (await shown()).map((n) => n.body)).toEqual(['¿la viste?'])
  // Something unreadable still shows a notification (Safari would take the subscription away).
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: 'not json' })
  await expect.poll(async () => (await shown()).map((n) => n.title).sort()).toEqual(['Ana en #general', 'FMRoom'])

  // The worker, once its notification is pressed, asks the open app to open the conversation.
  await page.evaluate((channelId) => {
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'OPEN_CHANNEL', channelId } }))
  }, general)
  await expect(page).toHaveURL(new RegExp(`/c/${general}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()
})
