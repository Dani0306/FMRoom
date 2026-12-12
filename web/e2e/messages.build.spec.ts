import { type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, signInWith } from './helpers.ts'
import { API_URL, countMessages, createActivePerson, freshChannel, headersFor, sendMessages, sendPicture, sendVideo, sendVoiceNote, sql } from './local-stack.ts'

// On the production build (`npm run preview`, port 4173): the service worker for the offline
// tests, and React in production mode for the speed budgets.

type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })

/** Signs in on a channel, then reloads once so the service worker controls the page. */
async function openUnderWorker(page: Page, person: Person, channelId: string) {
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
}

/** Chrome's "4× CPU slowdown", the spec's throttled profile for the speed budgets. */
async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
}

test('M2 offline: a send shows "No enviado", survives a reload with the conversation, and goes out once when the network returns', async ({ page, context }) => {
  test.setTimeout(60_000)
  const [ana] = await Promise.all([createActivePerson('off')])
  const { id } = await freshChannel(ana, 'public')
  await sendMessages(ana, id, ['Escrito con red'])
  await openUnderWorker(page, ana, id)
  await expect(log(page).getByText('Escrito con red')).toBeVisible()
  await expect.poll(() => cachedQuery(page, ['messages', id])).toBeTruthy()

  await context.setOffline(true)
  await expect(page.getByText('Sin conexión')).toBeVisible()
  const text = `Sin red ${Date.now()}`
  await composer(page).fill(text)
  await composer(page).press('Enter')
  const row = log(page).getByRole('listitem').filter({ hasText: text })
  await expect(row.getByText('No enviado')).toBeVisible()
  await expect.poll(async () => ((await cachedQuery(page, ['messages', 'outbox'])) as unknown[] | undefined)?.length).toBe(1)

  // A reload with the network off: the conversation, and the message still waiting.
  await page.reload()
  await expect(log(page).getByText('Escrito con red')).toBeVisible()
  await expect(log(page).getByRole('listitem').filter({ hasText: text }).getByText('No enviado')).toBeVisible()

  // The connection returns: it goes out, once.
  await context.setOffline(false)
  await expect(log(page).getByRole('listitem').filter({ hasText: text }).getByText('No enviado')).toHaveCount(0, { timeout: 10_000 })
  await expect.poll(() => countMessages(ana, id, text)).toBe(1)
  await expect(page.getByText('Sin conexión')).toHaveCount(0)
})

test('budget 5: a channel seen before paints its cached messages in under 100 ms (4× CPU)', async ({ page }) => {
  test.setTimeout(60_000)
  const [ana] = await Promise.all([createActivePerson('b5')])
  const first = await freshChannel(ana, 'public')
  const second = await freshChannel(ana, 'public')
  await sendMessages(ana, first.id, Array.from({ length: 50 }, (_, index) => `Primero ${index + 1}`))
  await sendMessages(ana, second.id, ['Segundo canal'])
  await openUnderWorker(page, ana, first.id)
  await expect(log(page).getByText('Primero 50')).toBeVisible()
  await sidebar(page).getByRole('link', { name: second.name }).click()
  await expect(log(page).getByText('Segundo canal')).toBeVisible()
  await throttle(page)

  const painted = await page.evaluate(
    ({ name, wanted }) =>
      new Promise<number>((resolve) => {
        const link = [...document.querySelectorAll('nav a')].find((anchor) => anchor.textContent === name) as HTMLElement
        const start = performance.now()
        link.click()
        const check = () => (document.querySelector('[role=log]')?.textContent?.includes(wanted) ? resolve(performance.now() - start) : requestAnimationFrame(check))
        requestAnimationFrame(check)
      }),
    { name: first.name, wanted: 'Primero 50' },
  )
  console.log(`budget 5: cached messages painted ${Math.round(painted)} ms after the press (4× CPU)`)
  expect(painted).toBeLessThan(100)
})

test('budget 7: no layout shift while older pages load; budget 9: 500 messages back with no task over 50 ms (4× CPU)', async ({ page }) => {
  test.setTimeout(180_000)
  const [ana, bob] = await Promise.all([createActivePerson('b9'), createActivePerson('b9m')])
  const { id } = await freshChannel(ana, 'public', [bob])
  // Every fifth answers the one before it, so rows with a quote are measured too (M5); a picture
  // after each 125, so pictures load in the older pages while they are measured (M6), two voice
  // notes (M7), two videos (037) and two task notices after each 125 (O7): 516 rows, so the oldest
  // page is short too.
  for (let start = 0; start < 500; start += 125) {
    // Every tenth mentions someone, so rows with a chip are measured too (O2).
    await sendMessages(
      ana,
      id,
      Array.from({ length: 125 }, (_, index) => `Mensaje número ${start + index + 1} de quinientos, para medir el desplazamiento${index % 10 === 9 ? ` @${bob.username}` : ''}`),
      { replyEvery: 5 },
    )
    await sendPicture(ana, id, `Imagen después del ${start + 125}`, { width: 1200, height: 800 })
    // And a voice note (M7): its row has a fixed height, drawn from stored peaks.
    if (start % 250 === 0) await sendVoiceNote(ana, id)
    // And a video (037): a box of its stored size with its poster, nothing of it fetched.
    else await sendVideo(ana, id)
    // And a task made and moved (O7): two notices, the database's own quiet lines.
    const task = crypto.randomUUID()
    const headers = await headersFor(ana)
    await fetch(`${API_URL}/rest/v1/tasks`, { method: 'POST', headers, body: JSON.stringify({ id: task, channel_id: id, title: `Tarea ${start}`, owner_id: bob.id }) })
    await fetch(`${API_URL}/rest/v1/tasks?id=eq.${task}`, { method: 'PATCH', headers, body: JSON.stringify({ status: 'done' }) })
  }
  // And reactions (M9): two chips on every twentieth message, so rows with chips are measured too.
  await sql(`insert into public.reactions (message_id, channel_id, user_id, emoji)
    select m.id, m.channel_id, u, e from (
      select id, channel_id, row_number() over (order by created_at) as n from public.messages where channel_id = '${id}' and kind = 'text'
    ) m, unnest(array['${ana.id}', '${bob.id}']::uuid[]) u, unnest(array['thumbs_up', 'fire']::public.reaction_emoji[]) e
    where m.n % 20 = 0`)
  await openUnderWorker(page, ana, id)
  await expect(log(page).getByText('Mensaje número 500 de quinientos', { exact: false })).toBeVisible()
  await throttle(page)

  await page.evaluate(() => {
    const record = window as unknown as { shifts: number; longest: number; tasks: number; frames: number }
    record.shifts = 0
    record.longest = 0
    record.tasks = 0
    record.frames = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) record.frames = Math.max(record.frames, entry.duration)
    }).observe({ type: 'long-animation-frame' })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] })[]) {
        if (entry.hadRecentInput) continue
        record.shifts += entry.value
        const debug = window as unknown as { shiftLog?: string[] }
        debug.shiftLog ??= []
        for (const source of entry.sources) {
          const node = source.node as HTMLElement | undefined
          debug.shiftLog.push(`${entry.value.toFixed(3)} ${node?.tagName ?? '?'}.${String(node?.className ?? '').slice(0, 30)} "${(node?.textContent ?? '').slice(0, 30)}" y ${Math.round(source.previousRect.y)}→${Math.round(source.currentRect.y)} h ${Math.round(source.previousRect.height)}→${Math.round(source.currentRect.height)}`)
        }
      }
    }).observe({ type: 'layout-shift' })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        record.tasks += 1
        record.longest = Math.max(record.longest, entry.duration)
      }
    }).observe({ type: 'longtask' })
  })

  // The observer must see a long task when there is one: 80 ms of work, then start counting afresh.
  // (Work run by `evaluate` itself is not a task of the page: run it from a timer, as the app's is.)
  const proved = await page.evaluate(async () => {
    setTimeout(() => {
      const until = performance.now() + 80
      while (performance.now() < until) {
        // busy on purpose
      }
    }, 0)
    await new Promise((resolve) => setTimeout(resolve, 300))
    const record = window as unknown as { shifts: number; longest: number; tasks: number }
    const seen = record.tasks
    record.tasks = 0
    record.longest = 0
    record.shifts = 0
    ;(record as unknown as { frames: number }).frames = 0
    return seen
  })
  expect(proved).toBeGreaterThan(0)

  // Scroll to the top until the very first message is there: 10 pages of 50.
  for (let step = 0; step < 60; step++) {
    if (await log(page).getByText('Mensaje número 1 de quinientos', { exact: false }).count()) break
    await log(page).evaluate((element) => {
      element.scrollTop = 0
    })
    await page.waitForTimeout(250)
  }
  await expect(log(page).getByText('Mensaje número 1 de quinientos', { exact: false })).toBeAttached()
  const result = await page.evaluate(() => {
    const record = window as unknown as { shifts: number; longest: number; tasks: number; frames: number }
    return { shifts: record.shifts, longest: record.longest, tasks: record.tasks, frames: record.frames }
  })
  console.log(((await page.evaluate(() => (window as unknown as { shiftLog?: string[] }).shiftLog)) ?? []).slice(0, 12).join('\n'))
  console.log(`budget 7: layout shift while 9 older pages loaded = ${result.shifts.toFixed(4)}; budget 9: ${result.tasks} long tasks, the longest ${Math.round(result.longest)} ms; the longest animation frame ${Math.round(result.frames)} ms (4× CPU)`)
  expect(result.shifts).toBeLessThan(0.01)
  expect(result.longest).toBeLessThanOrEqual(50)
})
