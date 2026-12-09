import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, openDmFor, sendMessages, sql, VAPID_PUBLIC_KEY } from './local-stack.ts'
import { browserKeys, decryptPush, startPushService, verifyVapid, type BrowserKeys } from './push-service.ts'

// O4: push notifications, against the tests' own push service (e2e/push-service.ts).
type Person = Awaited<ReturnType<typeof createActivePerson>>
type Push = { title: string; body: string; channel_id: string; tag: string }
const suffix = () => Math.random().toString(36).slice(2, 8)

/** A device of this person's, as a browser would store it, at the test push service. */
async function subscribe(person: Person, endpoint: string, keys: BrowserKeys) {
  const answer = await fetch(`${API_URL}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({ user_id: person.id, endpoint, p256dh: keys.p256dh, auth: keys.authText }),
  })
  expect(answer.status).toBe(201)
}

async function patchAs(person: Person, path: string, body: object) {
  const answer = await fetch(`${API_URL}/rest/v1/${path}`, { method: 'PATCH', headers: await headersFor(person), body: JSON.stringify(body) })
  expect(answer.status).toBeLessThan(300)
}

test('O4: who is told, in their own language, encrypted to their device; never the author; a gone device is deleted', async () => {
  const service = await startPushService()
  try {
    const [ana, beto, caro] = await Promise.all([createActivePerson('pa'), createActivePerson('pb'), createActivePerson('pc')])
    const channel = await freshChannel(ana, 'public', [beto, caro])
    await patchAs(caro, `profiles?id=eq.${caro.id}`, { locale: 'en' })
    await patchAs(caro, `channel_members?channel_id=eq.${channel.id}&user_id=eq.${caro.id}`, { notify: 'all' })
    const keys = { ana: browserKeys(), beto: browserKeys(), caro: browserKeys() }
    const path = { ana: `/ana-${suffix()}`, beto: `/beto-${suffix()}`, caro: `/caro-${suffix()}` }
    await subscribe(ana, service.origin + path.ana, keys.ana)
    await subscribe(beto, service.origin + path.beto, keys.beto)
    await subscribe(caro, service.origin + path.caro, keys.caro)

    // A mention: Beto (mentions only) and Caro (all messages, in English).
    const sentAt = Date.now()
    await sendMessages(ana, channel.id, [`@${beto.username} mira el master\nsegunda línea`])
    const toBeto = await service.next(path.beto, 1)
    console.log(`O4: the push reached the push service ${toBeto.at - sentAt} ms after the send`)
    expect(decryptPush(toBeto.body, keys.beto)).toEqual({
      title: `${ana.displayName} en #${channel.name}`,
      body: `@${beto.username} mira el master`,
      channel_id: channel.id,
      tag: channel.id,
    })
    expect(toBeto.headers).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '3600', urgency: 'high' })
    const vapid = verifyVapid(toBeto.headers.authorization)
    expect(vapid).toMatchObject({ aud: service.origin, k: VAPID_PUBLIC_KEY, sub: 'mailto:push@fmroom.test' })
    expect(vapid.exp * 1000).toBeGreaterThan(Date.now())
    expect((decryptPush((await service.next(path.caro, 1)).body, keys.caro) as Push).title).toBe(`${ana.displayName} in #${channel.name}`)

    // A plain message: Caro only. Muted Beto: not even a mention.
    await sendMessages(ana, channel.id, ['Solo texto'])
    expect((decryptPush((await service.next(path.caro, 2)).body, keys.caro) as Push).body).toBe('Solo texto')
    await patchAs(beto, `channel_members?channel_id=eq.${channel.id}&user_id=eq.${beto.id}`, { notify: 'none' })
    await sendMessages(ana, channel.id, [`@${beto.username} ¿estás?`])
    await service.next(path.caro, 3)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(service.at(path.beto)).toHaveLength(1)

    // A direct message tells the other person, under the author's name only.
    const dm = await openDmFor(ana, beto.id)
    await sendMessages(ana, dm, ['Hola, solo tú'])
    expect(decryptPush((await service.next(path.beto, 2)).body, keys.beto)).toMatchObject({ title: ana.displayName, body: 'Hola, solo tú', channel_id: dm })

    // The author is never told about their own messages.
    expect(service.at(path.ana)).toHaveLength(0)

    // A device the push service says is gone is deleted at once, and asked nothing again.
    service.answers.set(path.caro, 410)
    await sendMessages(ana, channel.id, ['Para un teléfono que ya no está'])
    await service.next(path.caro, 4)
    await expect.poll(() => sql(`select count(*) from public.push_subscriptions where endpoint = '${service.origin}${path.caro}'`)).toBe('0')
  } finally {
    await service.close()
  }
})

/** A session of this person's on a page, joined to its own topic first. */
async function session(browser: Browser, person: Person, next: string, options: { viewport?: { width: number; height: number }; userAgent?: string; push?: StubbedPush } = {}) {
  const context = await browser.newContext({ viewport: options.viewport ?? { width: 1280, height: 800 }, userAgent: options.userAgent })
  if (options.push) await stubPush(context, options.push)
  const page = await context.newPage()
  const ready = joinedTopic(page, `realtime:user:${person.id}`)
  await signInWith(page, { ...person, next })
  await ready
  return page
}

const focusRows = (person: Person, channelId: string) =>
  sql(`select count(*) from public.channel_focus where user_id = '${person.id}' and channel_id = '${channelId}' and until > now()`)

test('O4: nothing reaches a person who has the conversation open and in focus; once they leave it, it does', async ({ browser }) => {
  const service = await startPushService()
  try {
    const [ana, beto] = await Promise.all([createActivePerson('pd'), createActivePerson('pe')])
    const channel = await freshChannel(ana, 'public', [beto])
    const keys = browserKeys()
    const path = `/beto-${suffix()}`
    await subscribe(beto, service.origin + path, keys)

    const page = await session(browser, beto, `/c/${channel.id}`)
    await expect(page.getByRole('heading', { level: 1, name: channel.name })).toBeVisible()
    await expect.poll(() => focusRows(beto, channel.id)).toBe('1')
    await sendMessages(ana, channel.id, [`@${beto.username} lo estás viendo`])
    await new Promise((resolve) => setTimeout(resolve, 3000))
    expect(service.at(path)).toHaveLength(0)

    // He moves on: the note is cleared, and the next mention reaches him.
    await page.getByRole('link', { name: 'Explorar canales' }).click()
    await expect.poll(() => focusRows(beto, channel.id)).toBe('0')
    await sendMessages(ana, channel.id, [`@${beto.username} ahora no lo ves`])
    expect((decryptPush((await service.next(path, 1)).body, keys) as Push).body).toBe(`@${beto.username} ahora no lo ves`)
  } finally {
    await service.close()
  }
})

// The browser's push, replaced: Chrome under test has no push service to reach (that would need
// the internet). The permission prompt is counted; the subscription points at the test service.
type StubbedPush = { endpoint: string; p256dh: string; auth: string; permission: NotificationPermission }

async function stubPush(context: Awaited<ReturnType<Browser['newContext']>>, push: StubbedPush) {
  await context.addInitScript((options: StubbedPush) => {
    const record = { asked: 0, subscribed: 0, unsubscribed: 0 }
    ;(window as unknown as { push: typeof record }).push = record
    // Kept across reloads, as a browser keeps its permission and its subscription.
    let permission = (sessionStorage.getItem('stub:permission') as NotificationPermission | null) ?? options.permission
    const subscription = () => ({
      endpoint: options.endpoint,
      toJSON: () => ({ endpoint: options.endpoint, keys: { p256dh: options.p256dh, auth: options.auth } }),
      unsubscribe: async () => {
        record.unsubscribed += 1
        current = null
        sessionStorage.removeItem('stub:subscribed')
        return true
      },
    })
    let current: object | null = sessionStorage.getItem('stub:subscribed') ? subscription() : null
    const pushManager = {
      getSubscription: async () => current,
      subscribe: async () => {
        record.subscribed += 1
        current = subscription()
        sessionStorage.setItem('stub:subscribed', '1')
        return current
      },
    }
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => permission })
    Notification.requestPermission = async () => {
      record.asked += 1
      if (permission === 'default') permission = 'granted'
      sessionStorage.setItem('stub:permission', permission)
      return permission
    }
    navigator.serviceWorker.getRegistration = async () => ({ pushManager }) as unknown as ServiceWorkerRegistration
  }, push)
}

const pushRecord = (page: Page) => page.evaluate(() => (window as unknown as { push: { asked: number; subscribed: number; unsubscribed: number } }).push)
const toggle = (page: Page) => page.getByRole('switch', { name: 'Recibir notificaciones aquí' })
const deviceRows = (endpoint: string) => sql(`select count(*) from public.push_subscriptions where endpoint = '${endpoint}'`)

test('Settings: permission is asked only on the press; on stores this device and pushes arrive; off and sign-out forget it', async ({ browser }) => {
  const service = await startPushService()
  try {
    const [ana, beto] = await Promise.all([createActivePerson('pf'), createActivePerson('pg')])
    const channel = await freshChannel(ana, 'public', [beto])
    const keys = browserKeys()
    const endpoint = `${service.origin}/beto-${suffix()}`
    const page = await session(browser, beto, `/c/${channel.id}`, { push: { endpoint, p256dh: keys.p256dh, auth: keys.authText, permission: 'default' } })
    await expect(page.getByRole('heading', { level: 1, name: channel.name })).toBeVisible()
    // Within the app, as a person moves: leaving the conversation clears its focus note (a full
    // reload would leave it to lapse, 45 s).
    await page.getByRole('link', { name: new RegExp(`^${beto.displayName}`) }).last().click()
    await expect(page).toHaveURL(/\/settings/)
    await expect.poll(() => focusRows(beto, channel.id)).toBe('0')
    await expect(toggle(page)).not.toBeChecked()
    expect((await pushRecord(page)).asked).toBe(0)

    await toggle(page).click()
    await expect(toggle(page)).toBeChecked()
    expect(await pushRecord(page)).toMatchObject({ asked: 1, subscribed: 1 })
    await expect.poll(() => deviceRows(endpoint)).toBe('1')
    expect(await sql(`select user_id from public.push_subscriptions where endpoint = '${endpoint}'`)).toBe(beto.id)

    // The whole way: Ana mentions him, and his device is told.
    await sendMessages(ana, channel.id, [`@${beto.username} ya llegan`])
    expect((decryptPush((await service.next(endpoint.slice(service.origin.length), 1)).body, keys) as Push).body).toBe(`@${beto.username} ya llegan`)

    await toggle(page).click()
    await expect(toggle(page)).not.toBeChecked()
    await expect.poll(() => deviceRows(endpoint)).toBe('0')
    expect((await pushRecord(page)).unsubscribed).toBe(1)

    await toggle(page).click()
    await expect.poll(() => deviceRows(endpoint)).toBe('1')
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page).toHaveURL(/\/login/)
    await expect.poll(() => deviceRows(endpoint)).toBe('0')
  } finally {
    await service.close()
  }
})

test('Settings: blocked says how to allow it; an iPhone outside the app shows how to install it', async ({ browser }) => {
  const beto = await createActivePerson('ph')
  const fake = browserKeys()
  const blocked = await session(browser, beto, '/settings', { push: { endpoint: 'http://host.docker.internal:1/x', p256dh: fake.p256dh, auth: fake.authText, permission: 'denied' } })
  await expect(blocked.getByText('Las notificaciones de FMRoom están bloqueadas en este navegador.')).toBeVisible()
  await expect(blocked.getByText(/^En Chrome:/)).toBeVisible()
  await expect(toggle(blocked)).toHaveCount(0)

  const iphone = await session(browser, beto, '/settings', {
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  })
  await expect(iphone.getByText('En Safari, toca Compartir.')).toBeVisible()
  await expect(iphone.getByText('Elige «Agregar a inicio» y abre FMRoom desde ahí.')).toBeVisible()
  await expect(toggle(iphone)).toHaveCount(0)
})

for (const width of [360, 1280]) {
  test(`the notifications section fits at ${width} px in both themes`, async ({ browser }) => {
    const beto = await createActivePerson('pi')
    const fake = browserKeys()
    const page = await session(browser, beto, '/settings', {
      viewport: { width, height: 900 },
      push: { endpoint: `http://host.docker.internal:1/fit-${suffix()}`, p256dh: fake.p256dh, auth: fake.authText, permission: 'default' },
    })
    await toggle(page).click()
    await expect(toggle(page)).toBeChecked()
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      const section = page.getByRole('region', { name: 'Notificaciones en este dispositivo' })
      await expect(section.getByRole('switch')).toBeChecked()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await section.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`push-${width}-${theme}.png`) })
    }
  })
}
