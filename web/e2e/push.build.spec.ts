import { expect, test } from './fixtures.ts'
import { CHANNELS, signIn } from './helpers.ts'

// O4, against the built worker: a push delivered through the browser's own debugging protocol
// (ServiceWorker.deliverPushMessage, no push service) makes the worker show its notification;
// the worker's message to an open app opens the conversation. What the worker asks Chrome to
// show is recorded in the worker itself: headless Chrome's own list of shown notifications
// (getNotifications) came back empty in about half the runs although every showNotification
// resolved. Chrome showing it, and pressing it, are checked by hand.

type Shown = { title: string; options: { body?: string; tag?: string; renotify?: boolean; data?: { url: string; channelId: string | null } } }

test('a push shows its notification, one per conversation; the open app goes to the conversation it names', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await signIn(page, { who: 'beto', next: '/browse' })
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  // Controlled from its next load (AGENTS.md §11): only then does the worker name this page.
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)

  // The registration that controls THIS page: other tests' windows, running alongside, have
  // workers at the same address, and the protocol lists them all.
  const cdp = await context.newCDPSession(page)
  const { targetInfo } = await cdp.send('Target.getTargetInfo')
  const registration = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      const ours = versions.find((version) => version.controlledClients?.includes(targetInfo.targetId))
      if (ours) resolve(ours.registrationId)
    })
  })
  await cdp.send('ServiceWorker.enable')
  const registrationId = await registration
  // Every showNotification the worker makes, recorded before it reaches Chrome.
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  await worker.evaluate(() => {
    const scope = self as unknown as { registration: ServiceWorkerRegistration; shownForTest: unknown[] }
    scope.shownForTest = []
    const show = scope.registration.showNotification.bind(scope.registration)
    scope.registration.showNotification = (title, options) => {
      scope.shownForTest.push({ title, options })
      return show(title, options)
    }
  })
  const shown = () => worker.evaluate(() => (self as unknown as { shownForTest: Shown[] }).shownForTest)

  const general = CHANNELS.general
  const push = (data: unknown) => cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: JSON.stringify(data) })
  await push({ title: 'Ana en #general', body: '@beto mira esto', channel_id: general, tag: general })
  await expect.poll(shown).toEqual([
    {
      title: 'Ana en #general',
      options: { body: '@beto mira esto', icon: '/pwa-192x192.png', tag: general, renotify: true, data: { url: `/c/${general}`, channelId: general } },
    },
  ])
  // A newer message in the same conversation carries the same tag, so it takes the first one's place.
  await push({ title: 'Ana en #general', body: '¿la viste?', channel_id: general, tag: general })
  await expect.poll(async () => (await shown()).map((n) => [n.options.tag, n.options.body])).toEqual([
    [general, '@beto mira esto'],
    [general, '¿la viste?'],
  ])
  // Something unreadable still shows a notification (Safari would take the subscription away).
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: 'not json' })
  await expect.poll(async () => (await shown()).at(-1)).toEqual({ title: 'FMRoom', options: { icon: '/pwa-192x192.png', data: { url: '/', channelId: null } } })

  // The worker, once its notification is pressed, asks the open app to open the conversation.
  await page.evaluate((channelId) => {
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'OPEN_CHANNEL', channelId } }))
  }, general)
  await expect(page).toHaveURL(new RegExp(`/c/${general}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()
})
