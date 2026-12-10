import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages, sql } from './local-stack.ts'
import { browserKeys, decryptPush, startPushService } from './push-service.ts'

// O6: tasks, with fresh people and channels, the browsers in Medellín's time zone.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const ZONE = 'America/Bogota'
const dayIn = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date(Date.now() + offsetDays * 86_400_000))

async function session(browser: Browser, person: Person, next: string, viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport, timezoneId: ZONE })).newPage()
  const ready = joinedTopic(page, `realtime:user:${person.id}`)
  await signInWith(page, { ...person, next })
  await ready
  return page
}

/** A task made through the API as this person (the app's own path is tested through the page). */
async function taskAs(person: Person, task: { channel: string; title: string; owner: string; due?: string | null }) {
  const id = crypto.randomUUID()
  const answer = await fetch(`${API_URL}/rest/v1/tasks`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({ id, channel_id: task.channel, title: task.title, owner_id: task.owner, due_date: task.due ?? null }),
  })
  expect(answer.status).toBe(201)
  return id
}

const taskRow = (scope: Page | ReturnType<Page['locator']>, title: string) => scope.locator('li[data-task-id]').filter({ hasText: title })
const messageRow = (page: Page, text: string) => page.getByRole('log').getByRole('listitem').filter({ hasText: text })

test('O6: a task made from a message appears in the other browser and in its owner\'s /tasks, reading today; Done shows in both', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ta'), createActivePerson('tb')])
  const channel = await freshChannel(ana, 'public', [beto])
  const text = `Revisar la mezcla del master ${Math.random().toString(36).slice(2, 6)}`
  await sendMessages(beto, channel.id, [text])
  const anaPage = await session(browser, ana, `/c/${channel.id}`)
  const betoPage = await session(browser, beto, `/c/${channel.id}`)

  // Beto keeps his conversation's Tareas open.
  await betoPage.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  await expect(betoPage.getByText('No hay tareas.')).toBeVisible()

  // Ana: the message's actions → Crear tarea: the title is the message.
  await messageRow(anaPage, text).hover()
  await messageRow(anaPage, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
  await anaPage.getByRole('menuitem', { name: 'Crear tarea' }).click()
  const form = anaPage.getByRole('region', { name: 'Nueva tarea' })
  await expect(form.getByLabel('Tarea')).toHaveValue(text)
  await form.getByRole('combobox', { name: 'Responsable' }).click()
  await anaPage.getByRole('option', { name: beto.displayName }).click()
  await form.getByLabel('Fecha límite').fill(dayIn(0))
  const createdAt = Date.now()
  await form.getByRole('button', { name: 'Crear tarea' }).click()

  // Beto's open panel shows it, live, due today.
  const inBeto = taskRow(betoPage, text)
  await expect(inBeto).toBeVisible({ timeout: 1000 })
  console.log(`O6: the task in the other browser's panel ${Date.now() - createdAt} ms after Crear tarea`)
  await expect(inBeto).toContainText('Hoy')
  await expect(betoPage.getByRole('heading', { name: 'Por hacer (1)' })).toBeVisible()

  // And in his /tasks, where he moves it to Hecha.
  await betoPage.keyboard.press('Escape')
  await betoPage.getByRole('link', { name: 'Tareas' }).click()
  await expect(betoPage.getByRole('heading', { level: 1, name: 'Mis tareas' })).toBeVisible()
  const mine = taskRow(betoPage, text)
  await expect(mine).toContainText('Hoy')
  await expect(mine.getByRole('link', { name: `#${channel.name}` })).toBeVisible()
  await mine.getByRole('button', { name: 'Estado: Por hacer' }).click()
  const movedAt = Date.now()
  await betoPage.getByRole('menuitemradio', { name: 'Hecha' }).click()
  await expect(betoPage.getByRole('heading', { name: 'Hechas (1)' })).toBeVisible()

  // Ana's panel shows it done, live.
  await expect(anaPage.getByRole('heading', { name: 'Hechas (1)' })).toBeVisible({ timeout: 1000 })
  console.log(`O6: Done in the other browser ${Date.now() - movedAt} ms after the choice`)
  await expect(taskRow(anaPage, text).getByRole('button', { name: 'Estado: Hecha' })).toBeVisible()
  // The task links back to its message.
  expect(await sql(`select source_message_id is not null from public.tasks where title = '${text}'`)).toBe('t')
})

test("today and overdue in Medellín's own day; only the creator or an admin deletes; an archived channel's tasks are read only", async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('tc'), createActivePerson('td')])
  const channel = await freshChannel(ana, 'public', [beto])
  const due = await taskAs(ana, { channel: channel.id, title: 'Para hoy', owner: beto.id, due: dayIn(0) })
  await taskAs(ana, { channel: channel.id, title: 'De ayer', owner: beto.id, due: dayIn(-1) })
  const page = await session(browser, beto, `/c/${channel.id}`)
  await page.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  await expect(taskRow(page, 'Para hoy')).toContainText('Hoy')
  await expect(taskRow(page, 'Para hoy')).not.toContainText('Vencida')
  await expect(taskRow(page, 'De ayer')).toContainText('Vencida')

  // Beto did not make it and is no admin: no Eliminar, and a direct request deletes nothing.
  await taskRow(page, 'Para hoy').getByRole('button', { name: 'Acciones de la tarea' }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Editar'])
  await page.keyboard.press('Escape')
  const refused = await fetch(`${API_URL}/rest/v1/tasks?id=eq.${due}`, { method: 'DELETE', headers: { ...(await headersFor(beto)), Prefer: 'return=representation' } })
  expect(await refused.json()).toEqual([])
  expect(await sql(`select count(*) from public.tasks where id = '${due}'`)).toBe('1')

  // Ana, its creator, deletes it; Beto's panel loses it live.
  const anaPage = await session(browser, ana, `/c/${channel.id}`)
  await anaPage.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  await taskRow(anaPage, 'Para hoy').getByRole('button', { name: 'Acciones de la tarea' }).click()
  await anaPage.getByRole('menuitem', { name: 'Eliminar' }).click()
  await anaPage.getByRole('dialog', { name: '¿Eliminar esta tarea?' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(taskRow(page, 'Para hoy')).toHaveCount(0, { timeout: 1000 })

  // Archived: read only.
  await fetch(`${API_URL}/rest/v1/channels?id=eq.${channel.id}`, { method: 'PATCH', headers: await headersFor(ana), body: JSON.stringify({ archived_at: new Date().toISOString() }) })
  const archived = await session(browser, beto, `/c/${channel.id}`)
  await archived.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  await expect(archived.getByText('Este canal está archivado: sus tareas solo se pueden leer.')).toBeVisible()
  await expect(archived.getByRole('region', { name: 'Nueva tarea' })).toHaveCount(0)
  await expect(taskRow(archived, 'De ayer').getByRole('button', { name: /Estado/ })).toHaveCount(0)
})

test('giving someone a task tells their device, in their language; a task I give myself tells nobody', async () => {
  const service = await startPushService()
  try {
    const [ana, beto] = await Promise.all([createActivePerson('te'), createActivePerson('tf')])
    const channel = await freshChannel(ana, 'public', [beto])
    const keys = { ana: browserKeys(), beto: browserKeys() }
    const path = { ana: `/ana-${crypto.randomUUID().slice(0, 6)}`, beto: `/beto-${crypto.randomUUID().slice(0, 6)}` }
    for (const [person, key, at] of [[ana, keys.ana, path.ana], [beto, keys.beto, path.beto]] as const) {
      const saved = await fetch(`${API_URL}/rest/v1/push_subscriptions`, {
        method: 'POST',
        headers: await headersFor(person),
        body: JSON.stringify({ user_id: person.id, endpoint: service.origin + at, p256dh: key.p256dh, auth: key.authText }),
      })
      expect(saved.status).toBe(201)
    }
    await taskAs(ana, { channel: channel.id, title: 'Mezclar el single', owner: beto.id })
    expect(decryptPush((await service.next(path.beto, 1)).body, keys.beto)).toEqual({
      title: `${ana.displayName} te asignó una tarea en #${channel.name}`,
      body: 'Mezclar el single',
      channel_id: channel.id,
      tag: `task:${channel.id}`,
    })
    await taskAs(ana, { channel: channel.id, title: 'Para mí', owner: ana.id })
    await new Promise((resolve) => setTimeout(resolve, 2000))
    expect(service.at(path.ana)).toHaveLength(0)
  } finally {
    await service.close()
  }
})

for (const width of [360, 1280]) {
  test(`the task panel and /tasks fit at ${width} px in both themes`, async ({ browser }) => {
    const [ana, beto] = await Promise.all([createActivePerson('tg'), createActivePerson('th')])
    const channel = await freshChannel(ana, 'public', [beto])
    await taskAs(ana, { channel: channel.id, title: `${'Una tarea con un título larguísimo '.repeat(5)}fin`, owner: ana.id, due: dayIn(-2) })
    await taskAs(ana, { channel: channel.id, title: 'Corta', owner: beto.id, due: dayIn(0) })
    await taskAs(ana, { channel: channel.id, title: 'Sin fecha', owner: ana.id })
    const page = await session(browser, ana, `/c/${channel.id}`, { width, height: 800 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.goto(`/c/${channel.id}`)
      await page.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
      await expect(taskRow(page, 'Corta')).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`tasks-panel-${width}-${theme}.png`) })
      await page.keyboard.press('Escape')
      await page.goto('/tasks')
      await expect(taskRow(page, 'Sin fecha')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.screenshot({ path: test.info().outputPath(`tasks-mine-${width}-${theme}.png`) })
    }
  })
}
