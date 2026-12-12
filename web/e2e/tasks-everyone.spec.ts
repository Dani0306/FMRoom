import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor } from './local-stack.ts'
import { browserKeys, decryptPush, startPushService } from './push-service.ts'

// O8: tasks for everyone in a conversation, with fresh people and channels, in Medellín's zone.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const ZONE = 'America/Bogota'

async function session(browser: Browser, person: Person, next: string, watch: string[], viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport, timezoneId: ZONE })).newPage()
  const ready = Promise.all([joinedTopic(page, `realtime:user:${person.id}`), ...watch.map((id) => joinedTopic(page, `realtime:channel:${id}`))])
  await signInWith(page, { ...person, next })
  await ready
  return page
}

const taskRow = (scope: Page | ReturnType<Page['locator']>, title: string) => scope.locator('li[data-task-id]').filter({ hasText: title })

async function subscribe(person: Person, origin: string, path: string, key: ReturnType<typeof browserKeys>) {
  const saved = await fetch(`${API_URL}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({ user_id: person.id, endpoint: origin + path, p256dh: key.p256dh, auth: key.authText }),
  })
  expect(saved.status).toBe(201)
}

test('O8: a task for everyone shows in the other browser and in their /tasks as Todos; they move it to Done, in both, and the notice says who; the others are told, never the giver', async ({ browser }) => {
  const service = await startPushService()
  try {
    const [ana, beto, caro] = await Promise.all([createActivePerson('ea'), createActivePerson('eb'), createActivePerson('ec')])
    const channel = await freshChannel(ana, 'public', [beto, caro])
    const keys = { ana: browserKeys(), caro: browserKeys() }
    const path = { ana: `/ana-${crypto.randomUUID().slice(0, 6)}`, caro: `/caro-${crypto.randomUUID().slice(0, 6)}` }
    await subscribe(ana, service.origin, path.ana, keys.ana)
    await subscribe(caro, service.origin, path.caro, keys.caro)
    const title = `Revisar portada ${Math.random().toString(36).slice(2, 6)}`

    const anaPage = await session(browser, ana, `/c/${channel.id}`, [channel.id])
    const betoPage = await session(browser, beto, `/c/${channel.id}`, [channel.id])
    await betoPage.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()

    // Ana: a new task for "Todos".
    await anaPage.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
    const form = anaPage.getByRole('region', { name: 'Nueva tarea' })
    await form.getByLabel('Tarea').fill(title)
    await form.getByRole('combobox', { name: 'Responsable' }).click()
    await anaPage.getByRole('option', { name: 'Todos' }).click()
    const createdAt = Date.now()
    await form.getByRole('button', { name: 'Crear tarea' }).click()

    const inBeto = taskRow(betoPage, title)
    await expect(inBeto).toBeVisible({ timeout: 1000 })
    console.log(`O8: the task in the other browser's panel ${Date.now() - createdAt} ms after Crear tarea`)
    await expect(inBeto).toContainText('Todos')

    // Caro's device is told, as everyone; Ana, who gave it, is not.
    expect(decryptPush((await service.next(path.caro, 1)).body, keys.caro)).toMatchObject({
      title: `${ana.displayName} asignó una tarea a todos en #${channel.name}`,
      body: title,
    })

    // Beto's /tasks has it; he moves it to Hecha there.
    await betoPage.keyboard.press('Escape')
    await betoPage.getByRole('link', { name: 'Tareas' }).click()
    const mine = taskRow(betoPage, title)
    await expect(mine).toContainText('Todos')
    await mine.getByRole('button', { name: 'Estado: Por hacer' }).click()
    const movedAt = Date.now()
    await betoPage.getByRole('menuitemradio', { name: 'Hecha' }).click()
    await expect(betoPage.getByRole('heading', { name: 'Hechas (1)' })).toBeVisible()

    // Done in Ana's panel too, and the conversation records who did it.
    await expect(taskRow(anaPage, title).getByRole('button', { name: 'Estado: Hecha' })).toBeVisible({ timeout: 1000 })
    console.log(`O8: Done in the other browser ${Date.now() - movedAt} ms after the choice`)
    await anaPage.keyboard.press('Escape')
    await expect(anaPage.getByRole('log').getByText(`${ana.displayName} creó la tarea «${title}» para todos`)).toBeVisible()
    await expect(anaPage.getByRole('log').getByText(`${beto.displayName} marcó «${title}» como hecha`)).toBeVisible()

    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(service.at(path.ana)).toHaveLength(0)
  } finally {
    await service.close()
  }
})

for (const width of [360, 1280]) {
  test(`O8: the form's Todos and a task for everyone fit at ${width} px in both themes`, async ({ browser }) => {
    const [ana, beto] = await Promise.all([createActivePerson('ed'), createActivePerson('ee')])
    const channel = await freshChannel(ana, 'public', [beto])
    await fetch(`${API_URL}/rest/v1/tasks`, {
      method: 'POST',
      headers: await headersFor(ana),
      body: JSON.stringify({ id: crypto.randomUUID(), channel_id: channel.id, title: `${'Para todo el canal '.repeat(6)}fin`, owner_id: null }),
    })
    const page = await session(browser, ana, `/c/${channel.id}`, [channel.id], { width, height: 800 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.goto(`/c/${channel.id}`)
      await page.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
      await expect(taskRow(page, 'Para todo el canal')).toContainText('Todos')
      await page.getByRole('region', { name: 'Nueva tarea' }).getByRole('combobox', { name: 'Responsable' }).click()
      await expect(page.getByRole('option', { name: 'Todos' })).toBeVisible()
      await page.keyboard.press('Escape')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    }
  })
}
