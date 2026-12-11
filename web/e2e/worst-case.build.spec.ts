import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages, sql } from './local-stack.ts'

// P3's worst-case pass, on the production build (the `budgets` project: alone, after every other
// test). The data is the worst the schema allows, in shapes real people produce (the break-ui
// catalog): names at their 60-character limit, one letter, CJK, an emoji first, right to left; a
// 50-character channel name and a 250-character topic; a 4,000-character message with no spaces, a
// long address and email; a 200-character task; 60 channels with unread counts past 99; a channel
// with 5,000 messages. Each screen at 360 and 1280 px in both themes: nothing scrolls sideways, no
// control leaves the screen; screenshots kept for review. Budgets 5 and 9 measured in the big channel.

type Person = Awaited<ReturnType<typeof createActivePerson>>
test.describe.configure({ mode: 'serial' })

const NAMES = {
  long: 'Aleksandra Wiśniewska-Kowalczyk de la Cruz y Montgomery III', // 60
  one: 'J',
  cjk: '王秀英',
  emoji: '🦊 Fox Ólafsson',
  rtl: 'نور الهدى عبد الرحمن',
}
// 50 characters; public names are unique, so each run ends it with 4 characters of its channel id.
const bigName = (id: string) => `Benachrichtigungseinstellungen und Produktion ${id.slice(0, 4)}`
const TOPIC = ('Revisión de mezclas, masters y entregas para las plataformas; ' + 'todo lo que el equipo necesita antes del lanzamiento del álbum. ').repeat(3).slice(0, 250)
const LONG_WORD = 'Supercalifragilístico'.repeat(200).slice(0, 4000)
const LONG_URL = 'https://example.com/workspaces/fmr/projects/q3-lanzamiento/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved&sort=newest'
const LONG_EMAIL = 'bartholomew.fitzgerald@northwind-industries-holdings.example.com'
const TASK_TITLE = 'Revisar la mezcla final del sencillo con el ingeniero, comparar con la referencia del productor, exportar los stems en 24 bits y subir todo a la carpeta compartida antes del viernes'.padEnd(200, '.').slice(0, 200)

let viewer: Person
let authors: Person[]
let big: { id: string; name: string }

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
const log = (page: Page) => page.getByRole('log')
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** What sticks out past the right edge, to name the culprit when something scrolls sideways. */
const widest = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((element) => element.getBoundingClientRect().right > innerWidth + 1 && element.getBoundingClientRect().width > 0)
      .slice(0, 6)
      .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)} right=${Math.round(element.getBoundingClientRect().right)} "${(element.textContent ?? '').slice(0, 25)}"`),
  )

/** Every visible button and link inside the screen's width (none pushed off the edge). */
const offscreen = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], [role=button]')]
      .filter((element) => {
        const box = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && !element.closest('[aria-hidden=true], [inert]')
      })
      .filter((element) => {
        const box = element.getBoundingClientRect()
        return box.left < -1 || box.right > innerWidth + 1
      })
      .map((element) => element.getAttribute('aria-label') ?? element.textContent?.slice(0, 30) ?? element.tagName),
  )

/** A shown text box wider than its own box (overflowing instead of wrapping or truncating). */
const spilling = (page: Page, selector: string) =>
  page.evaluate(
    (css) =>
      [...document.querySelectorAll(css)]
        .filter((element) => element.getBoundingClientRect().width > 0 && element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflowX === 'visible')
        .map((element) => element.textContent?.slice(0, 40)),
    selector,
  )

test.beforeAll(async () => {
  test.setTimeout(240_000)
  viewer = await createActivePerson('wv')
  authors = await Promise.all(['wa', 'wb', 'wc', 'wd', 'we'].map((prefix) => createActivePerson(prefix)))
  const names = [NAMES.long, NAMES.one, NAMES.cjk, NAMES.emoji, NAMES.rtl]
  // The viewer: a 60-character name too, and a company admin, to see /admin with these people.
  await sql(`update public.profiles set display_name = '${NAMES.long.slice(0, 57)} Jr' , role = 'admin' where id = '${viewer.id}'`)
  for (const [index, author] of authors.entries()) {
    await sql(`update public.profiles set display_name = '${names[index]!.replaceAll("'", "''")}' where id = '${author.id}'`)
  }

  // The big channel: 50-character name, 250-character topic, five members with the worst names.
  const made = await freshChannel(viewer, 'public', authors)
  big = { id: made.id, name: bigName(made.id) }
  await sql(`update public.channels set name = '${big.name}', topic = '${TOPIC.replaceAll("'", "''")}' where id = '${big.id}'`)
  // 4,990 older messages in one statement, triggers off for the load (no events, no pushes).
  const ids = authors.map((author) => `'${author.id}'`).join(',')
  await sql(`set session_replication_role = replica;
    insert into public.messages (id, channel_id, author_id, body, created_at)
    select gen_random_uuid(), '${big.id}', (array[${ids}]::uuid[])[1 + i % 5],
      'Mensaje antiguo ' || i || case when i % 7 = 0 then ' — una línea más larga para que algunas filas ocupen dos o tres renglones en un teléfono' else '' end,
      now() - make_interval(secs => i * 60)
    from generate_series(1, 4990) i;`)
  // The newest, through the API as the people themselves: mentions, links, a word with no spaces.
  const [long, one, cjk, emoji, rtl] = authors as [Person, Person, Person, Person, Person]
  await sendMessages(long, big.id, [LONG_WORD])
  await sendMessages(one, big.id, [`Mira ${LONG_URL}`])
  await sendMessages(cjk, big.id, [`Escríbele a ${LONG_EMAIL} @${long.username}`])
  await sendMessages(emoji, big.id, ['k'])
  await sendMessages(rtl, big.id, [`@${viewer.username} ${'¿Listo el máster? '.repeat(20)}`])
  const [withFile] = await sendMessages(long, big.id, ['Los archivos'])
  await sql(`insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes) values
    (gen_random_uuid(), '${withFile}', '${big.id}', 0, 'file', '${big.id}/${withFile}/${crypto.randomUUID()}.pdf', 'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf', 'application/pdf', 1287340),
    (gen_random_uuid(), '${withFile}', '${big.id}', 1, 'file', '${big.id}/${withFile}/${crypto.randomUUID()}.heic', 'IMG_20250914_183022_HDR_portrait_edited_edited.HEIC', 'image/heic', 4821330)`)
  const [last] = await sendMessages(long, big.id, ['Último mensaje del canal grande'])
  // A 200-character task, given to the 60-character name, overdue.
  const task = await fetch(`${API_URL}/rest/v1/tasks`, {
    method: 'POST',
    headers: await headersFor(viewer),
    body: JSON.stringify({ id: crypto.randomUUID(), channel_id: big.id, title: TASK_TITLE, owner_id: long.id, due_date: '2026-01-15', source_message_id: last }),
  })
  expect(task.status).toBe(201)

  // 60 channels in the sidebar: 50-character names, one of a single letter; three with unread
  // counts (150, so "99+"; 12; and mentions). Unread means after the viewer joined: the loaded
  // messages are stamped in the last fraction of a second, after the channels were made.
  const headers = await headersFor(viewer)
  const sixty: string[] = []
  for (let index = 1; index <= 59; index++) {
    const id = crypto.randomUUID()
    const name = `${['Mezcla y máster del álbum de Lentino', 'Producción audiovisual — videoclips', 'Contratos, regalías y distribución'][index % 3]} ${String(index).padStart(2, '0')}`.slice(0, 50)
    const made = await fetch(`${API_URL}/rest/v1/channels`, { method: 'POST', headers, body: JSON.stringify({ id, kind: index % 4 === 0 ? 'private' : 'public', name: `${name} ${big.id.slice(0, 4)}`.slice(0, 50) }) })
    expect(made.status).toBe(201)
    sixty.push(id)
  }
  // A private channel named with one letter (private names may repeat, so every run can make one).
  expect((await fetch(`${API_URL}/rest/v1/channels`, { method: 'POST', headers, body: JSON.stringify({ id: crypto.randomUUID(), kind: 'private', name: 'a' }) })).status).toBe(201)
  await sql(`set session_replication_role = replica;
    insert into public.channel_members (channel_id, user_id) select c, '${long.id}' from unnest(array['${sixty[0]}','${sixty[1]}','${sixty[2]}']::uuid[]) c on conflict do nothing;
    insert into public.messages (id, channel_id, author_id, body, created_at)
      select gen_random_uuid(), '${sixty[0]}', '${long.id}', 'Sin leer ' || i, now() - make_interval(secs => i * 0.001) from generate_series(1, 150) i;
    insert into public.messages (id, channel_id, author_id, body, created_at)
      select gen_random_uuid(), '${sixty[1]}', '${long.id}', 'Sin leer ' || i, now() - make_interval(secs => i * 0.001) from generate_series(1, 12) i;
    update public.channels set last_message_at = now() where id in ('${sixty[0]}', '${sixty[1]}');`)
  await sendMessages(long, sixty[2]!, [`@${viewer.username} mira esto`])
})

test('the database refuses a name past its limit (200 characters)', async () => {
  const response = await fetch(`${API_URL}/rest/v1/profiles?id=eq.${viewer.id}`, {
    method: 'PATCH',
    headers: await headersFor(viewer),
    body: JSON.stringify({ display_name: 'Nombre '.repeat(29).slice(0, 200) }),
  })
  expect(response.status).toBe(400)
  expect(((await response.json()) as { code: string }).code).toBe('23514')
})

async function open(browser: Browser, width: number, colorScheme: 'light' | 'dark') {
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 800 : 900 }, colorScheme, timezoneId: 'America/Bogota' })
  const page = await context.newPage()
  await signInWith(page, { ...viewer, next: `/c/${big.id}` })
  await expect(log(page).getByText('Último mensaje del canal grande')).toBeVisible({ timeout: 15_000 })
  return page
}

for (const width of [360, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`worst case at ${width} px, ${colorScheme}: nothing spills, no control leaves the screen`, async ({ browser }, testInfo) => {
      test.setTimeout(120_000)
      const page = await open(browser, width, colorScheme)
      const shot = async (name: string) => {
        await page.waitForTimeout(250)
        await page.screenshot({ path: testInfo.outputPath(`${name}-${width}-${colorScheme}.png`) })
      }
      const check = async (where: string) => {
        const over = await sideways(page)
        expect({ where, sideways: over, widest: over ? await widest(page) : [] }).toEqual({ where, sideways: 0, widest: [] })
        expect({ where, offscreen: await offscreen(page) }).toEqual({ where, offscreen: [] })
        expect({ where, spilling: await spilling(page, '[role=log] li p, [role=log] li span, header h1, header p') }).toEqual({ where, spilling: [] })
      }

      // The conversation: the newest worst-case messages, header with the 50-character name.
      await check('conversation')
      // The empty composer is one line, however long the channel's name in its placeholder.
      const composer = (await page.getByRole('textbox', { name: 'Escribe un mensaje' }).boundingBox())!
      expect(composer.height).toBeLessThanOrEqual(46)
      await shot('conversation')
      await log(page).getByText(LONG_WORD.slice(0, 30)).scrollIntoViewIfNeeded()
      await check('the 4,000-character word')
      await shot('long-word')

      // The member panel.
      await page.getByRole('banner').getByRole('button', { name: /miembros/ }).click()
      const panel = page.getByRole('dialog', { name: big.name })
      await expect(panel.getByText(NAMES.rtl)).toBeVisible()
      await check('members')
      await shot('members')
      // The tasks tab: a 200-character title given to a 60-character name, overdue.
      await panel.getByRole('tab', { name: 'Tareas' }).click()
      await expect(panel.getByText(TASK_TITLE.slice(0, 40))).toBeVisible()
      await check('tasks')
      await shot('tasks')
      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden() // it slides out first: its buttons pass the edge on the way

      // The sidebar: 60 channels, "99+", a one-letter name.
      if (width < 768) {
        await page.goto('/channels')
      }
      await expect(sidebar(page).getByRole('link', { name: /^a\b/ })).toBeVisible()
      await expect(sidebar(page).getByText('99+')).toBeVisible()
      const rows = await sidebar(page).getByRole('link').evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().height)))
      expect(rows.length).toBeGreaterThanOrEqual(61)
      expect(new Set(rows.filter((height) => height > 0)).size).toBeLessThanOrEqual(2) // one height for rows, maybe one for the nav buttons
      await check('sidebar')
      await shot('sidebar')

      // /admin with these people, and search with a long file name.
      await page.goto('/admin')
      await expect(page.getByText(NAMES.long).first()).toBeVisible()
      await check('admin')
      await shot('admin')
      await page.goto(`/search?q=Board`)
      await page.getByRole('tab', { name: 'Archivos' }).click()
      await expect(page.getByText(/Q3 Board Deck/).first()).toBeVisible()
      await check('search')
      await shot('search')
    })
  }
}

test('budgets 5 and 9 in the 5,000-message channel; the 60-channel sidebar scrolls with no long task (4× CPU)', async ({ browser }) => {
  test.setTimeout(240_000)
  const page = await open(browser, 1280, 'light')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect(log(page).getByText('Último mensaje del canal grande')).toBeVisible()
  await sidebar(page).getByRole('link', { name: /^a\b/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'a' })).toBeVisible()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

  // Budget 5: back to the big channel, seen before.
  const painted = await page.evaluate((wanted) => {
    return new Promise<number>((resolve) => {
      const link = [...document.querySelectorAll('nav a')].find((anchor) => anchor.textContent?.startsWith('Benachrichtigungs')) as HTMLElement
      const start = performance.now()
      link.click()
      const check = () => (document.querySelector('[role=log]')?.textContent?.includes(wanted) ? resolve(performance.now() - start) : requestAnimationFrame(check))
      requestAnimationFrame(check)
    })
  }, 'Último mensaje del canal grande')

  // Budget 9: 500 messages back, then the sidebar scrolled top to bottom; no task over 50 ms.
  await page.evaluate(() => {
    const record = window as unknown as { longest: number; tasks: number }
    record.longest = 0
    record.tasks = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        record.tasks += 1
        record.longest = Math.max(record.longest, entry.duration)
      }
    }).observe({ type: 'longtask' })
  })
  for (let step = 0; step < 40; step++) {
    if ((await log(page).locator('li').count()) >= 500) break
    await log(page).evaluate((element) => {
      element.scrollTop = 0
    })
    await page.waitForTimeout(300)
  }
  expect(await log(page).locator('li').count()).toBeGreaterThanOrEqual(500)
  const list = sidebar(page).locator('.overflow-y-auto').first()
  for (let step = 0; step <= 10; step++) {
    await list.evaluate((element, fraction) => {
      element.scrollTop = element.scrollHeight * fraction
    }, step / 10)
    await page.waitForTimeout(100)
  }
  const result = await page.evaluate(() => {
    const record = window as unknown as { longest: number; tasks: number }
    return { longest: record.longest, tasks: record.tasks }
  })
  console.log(`worst case: budget 5 ${Math.round(painted)} ms back to the 5,000-message channel; budget 9 ${result.tasks} long tasks, the longest ${Math.round(result.longest)} ms, 500 back and the 60-channel sidebar scrolled (4× CPU)`)
  expect(painted).toBeLessThan(100)
  expect(result.longest).toBeLessThanOrEqual(50)
})
