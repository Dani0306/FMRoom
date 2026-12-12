import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages, sql } from './local-stack.ts'

// O7: task notices, with fresh people and channels, the browsers in Medellín's time zone.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const ZONE = 'America/Bogota'
const dayIn = (offsetDays: number) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date(Date.now() + offsetDays * 86_400_000))
/** A date as a notice writes it: the day and the month, with the year only when it is another year. */
function noticeDate(due: string, locale: 'es' | 'en') {
  const [year, month, day] = due.split('-').map(Number) as [number, number, number]
  const sameYear = year === new Date().getFullYear()
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
}

async function session(browser: Browser, person: Person, next: string, watch: string[], viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport, timezoneId: ZONE })).newPage()
  const ready = Promise.all([joinedTopic(page, `realtime:user:${person.id}`), ...watch.map((id) => joinedTopic(page, `realtime:channel:${id}`))])
  await signInWith(page, { ...person, next })
  await ready
  return page
}

/** A task request through the API as this person (the app's own path is O6's, and the status move below). */
async function tasks(person: Person, method: 'POST' | 'PATCH' | 'DELETE', body: Record<string, unknown>, id?: string) {
  const answer = await fetch(`${API_URL}/rest/v1/tasks${id ? `?id=eq.${id}` : ''}`, {
    method,
    headers: { ...(await headersFor(person)), Prefer: 'return=minimal' },
    ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }),
  })
  expect(answer.status, `${method} tasks`).toBeLessThan(300)
}

const log = (page: Page) => page.getByRole('log')
const rowTexts = async (page: Page) => (await log(page).getByRole('listitem').allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim())
const channelRow = (page: Page, name: string) => page.getByRole('region', { name: 'Canales', exact: true }).getByRole('link', { name: new RegExp(`^${name}`) })

test('O7: six task changes in one browser leave six notices in the other, live; quiet for the sidebar and push; kept after a reload', async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('na'), createActivePerson('nb'), createActivePerson('nc')])
  const channel = await freshChannel(ana, 'public', [beto, caro])
  // Caro would hear everything, on a device: a notice must still tell nobody.
  await sql(`update public.channel_members set notify = 'all' where user_id = '${caro.id}';
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('${caro.id}', 'https://fcm.googleapis.com/fcm/send/o7-${caro.id}', repeat('B', 87), repeat('a', 22));`)
  const title = `Master final ${Math.random().toString(36).slice(2, 6)}`
  const before = `Antes de la tarea ${title}`
  const after = `Después de la tarea ${title}`
  await sendMessages(caro, channel.id, [before])

  const anaPage = await session(browser, ana, `/c/${channel.id}`, [channel.id])
  const betoPage = await session(browser, beto, `/c/${channel.id}`, [channel.id])
  // Caro is elsewhere, so the conversation's count would rise for anything that counts.
  const caroPage = await session(browser, caro, '/tasks', [channel.id])
  await expect(channelRow(caroPage, channel.name)).toBeVisible()

  const id = crypto.randomUUID()
  const due = dayIn(3)
  const startedAt = Date.now()
  // 1. Created (through the API as Ana).
  await tasks(ana, 'POST', { id, channel_id: channel.id, title, owner_id: beto.id })
  await expect(log(betoPage).getByText(`${ana.displayName} creó la tarea «${title}» para ${beto.displayName}`)).toBeVisible({ timeout: 1000 })
  console.log(`O7: the first notice in the other browser ${Date.now() - startedAt} ms after the request`)
  // 2. In progress, in Ana's own panel.
  await anaPage.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  const row = anaPage.locator('li[data-task-id]').filter({ hasText: title })
  await row.getByRole('button', { name: 'Estado: Por hacer' }).click()
  const movedAt = Date.now()
  await anaPage.getByRole('menuitemradio', { name: 'En curso' }).click()
  await expect(log(betoPage).getByText(`${ana.displayName} marcó «${title}» como en curso`)).toBeVisible({ timeout: 1000 })
  console.log(`O7: the status notice in the other browser ${Date.now() - movedAt} ms after the choice`)
  await anaPage.keyboard.press('Escape')
  // 3–6. Done, given to Caro, a date, deleted.
  await tasks(ana, 'PATCH', { status: 'done' }, id)
  await tasks(ana, 'PATCH', { owner_id: caro.id }, id)
  await tasks(ana, 'PATCH', { due_date: due }, id)
  await tasks(ana, 'DELETE', {}, id)

  const expected = [
    `${ana.displayName} creó la tarea «${title}» para ${beto.displayName}`,
    `${ana.displayName} marcó «${title}» como en curso`,
    `${ana.displayName} marcó «${title}» como hecha`,
    `${ana.displayName} le asignó «${title}» a ${caro.displayName}`,
    `${ana.displayName} cambió la fecha de «${title}» al ${noticeDate(due, 'es')}`,
    `${ana.displayName} eliminó la tarea «${title}»`,
  ]
  // A row's text runs into its time ("…Prueba x2" + "0:31"): match each line by how it starts, never
  // by cutting a time off the end (a name ending in a digit and a one-digit hour fooled that).
  const notices = async (page: Page) =>
    (await rowTexts(page)).filter((text) => text.includes(`«${title}»`)).map((text) => expected.find((line) => text.startsWith(line)) ?? text)
  await expect.poll(() => notices(betoPage), { timeout: 2000 }).toEqual(expected)
  // Ana sees her own record too.
  await expect.poll(() => notices(anaPage)).toEqual(expected)

  // Quiet: Caro's sidebar never counted them, no push was asked for them...
  await expect(channelRow(caroPage, channel.name)).not.toHaveAccessibleName(/sin leer/)
  expect(
    await sql(`select count(*) from private.push_requests r join public.messages m on m.id = r.message_id where m.channel_id = '${channel.id}' and m.kind = 'task'`),
  ).toBe('0')
  // ...while a message people write still counts (the live path is working).
  await sendMessages(beto, channel.id, [after])
  await expect(channelRow(caroPage, channel.name)).toHaveAccessibleName(/1 mensaje sin leer/, { timeout: 1000 })

  // A reload keeps them in place, between the messages.
  await betoPage.reload()
  await expect(log(betoPage).getByText(after)).toBeVisible()
  const texts = await rowTexts(betoPage)
  const at = (text: string) => texts.findIndex((row) => row.includes(text))
  const order = [before, ...expected, after].map(at)
  expect(order.every((index) => index >= 0)).toBe(true)
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  // And a notice offers no actions.
  const noticeRow = log(betoPage).getByRole('listitem').filter({ hasText: expected[2]! })
  await noticeRow.hover()
  await expect(noticeRow.getByRole('button')).toHaveCount(0)
  await expect(noticeRow).not.toHaveAttribute('data-message-id')
})

test('O7: nobody edits, deletes, answers or writes a notice by request; an edit of two things reads owner first, in English', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('nd'), createActivePerson('ne')])
  const channel = await freshChannel(ana, 'public', [beto])
  await sql(`update public.profiles set locale = 'en' where id = '${beto.id}'`)
  const betoPage = await session(browser, beto, `/c/${channel.id}`, [channel.id])
  const title = `Mix ${Math.random().toString(36).slice(2, 6)}`
  const id = crypto.randomUUID()
  await tasks(ana, 'POST', { id, channel_id: channel.id, title, owner_id: ana.id })
  await tasks(ana, 'PATCH', { owner_id: beto.id, status: 'done' }, id)
  const owner = `${ana.displayName} gave “${title}” to ${beto.displayName}`
  const done = `${ana.displayName} marked “${title}” as done`
  await expect(log(betoPage).getByText(done)).toBeVisible({ timeout: 1000 })
  const texts = await rowTexts(betoPage)
  expect(texts.findIndex((text) => text.includes(owner))).toBeLessThan(texts.findIndex((text) => text.includes(done)))

  // The author, by direct request.
  const notice = await sql(`select id from public.messages where channel_id = '${channel.id}' and kind = 'task' order by created_at limit 1`)
  const headers = await headersFor(ana)
  const patch = (values: Record<string, unknown>) =>
    fetch(`${API_URL}/rest/v1/messages?id=eq.${notice}`, { method: 'PATCH', headers, body: JSON.stringify(values) }).then((answer) => answer.status)
  expect(await patch({ body: 'otra cosa' })).toBe(403)
  expect(await patch({ deleted_at: new Date().toISOString() })).toBe(403)
  const reply = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: crypto.randomUUID(), p_channel_id: channel.id, p_body: 'Respuesta', p_reply_to_id: notice }),
  })
  expect(reply.status).toBe(400)
  const forged = await fetch(`${API_URL}/rest/v1/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ id: crypto.randomUUID(), channel_id: channel.id, author_id: ana.id, body: '', kind: 'task', task_event: { action: 'deleted', title: 'falsa' } }),
  })
  expect(forged.status).toBe(403)
  expect(await sql(`select count(*) from public.messages where channel_id = '${channel.id}' and kind = 'task'`)).toBe('3')
})

test('O7: a notice with a 200-character title wraps inside its row at 360 and 1280, in both themes', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('nf'), createActivePerson('ng')])
  const channel = await freshChannel(ana, 'public', [beto])
  await tasks(ana, 'POST', { id: crypto.randomUUID(), channel_id: channel.id, title: 'Revisar'.padEnd(200, 'x'), owner_id: beto.id })
  for (const width of [360, 1280]) {
    for (const theme of ['light', 'dark'] as const) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: theme, timezoneId: ZONE })
      const page = await context.newPage()
      await signInWith(page, { ...beto, next: `/c/${channel.id}` })
      const line = log(page).getByText(/creó la tarea «Revisarxxx/)
      await expect(line).toBeVisible()
      const box = await line.boundingBox()
      expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await context.close()
    }
  }
})
