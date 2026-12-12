import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, openDmFor, sendMessages } from './local-stack.ts'

// O3: notification level and muting, with fresh people and channels. Ana is in two sessions.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const channels = (page: Page) => page.getByRole('region', { name: 'Canales', exact: true })
const rowOf = (page: Page, name: string) => channels(page).getByRole('link', { name: new RegExp(`^${name}`) })
const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Notificaciones:/ })
const badge = (page: Page) => page.evaluate(() => (window as unknown as { badge: number | null }).badge ?? 0)

/** A session on `next`, listening to its own topic and to the conversations given. */
async function session(browser: Browser, person: Person, next: string, watch: string[], viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport })
  await context.addInitScript(() => {
    const record = window as unknown as { badge: number | null }
    record.badge = null
    Object.assign(navigator, {
      setAppBadge: async (count?: number) => {
        record.badge = count ?? 0
      },
      clearAppBadge: async () => {
        record.badge = 0
      },
    })
  })
  const page = await context.newPage()
  const ready = Promise.all([joinedTopic(page, `realtime:user:${person.id}`), ...watch.map((id) => joinedTopic(page, `realtime:channel:${id}`))])
  await signInWith(page, { ...person, next })
  await ready
  return page
}

/** My level in a conversation, set straight through the API with my own token (another device). */
async function setLevelAs(person: Person, channelId: string, notify: string) {
  const answer = await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${channelId}&user_id=eq.${person.id}`, {
    method: 'PATCH',
    headers: { ...(await headersFor(person)), Prefer: 'return=representation' },
    body: JSON.stringify({ notify }),
  })
  return { status: answer.status, rows: (await answer.json()) as unknown[] }
}

async function choose(page: Page, level: string) {
  await bell(page).click()
  await page.getByRole('menuitemradio', { name: level }).click()
}

test('O3: muting quiets the row in both sessions live; a muted channel counts nothing and leaves a dot for mentions; every level holds on another device and after a reload', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('na'), createActivePerson('nb')])
  const busy = await freshChannel(ana, 'public', [beto])
  const quiet = await freshChannel(ana, 'public')
  const first = await session(browser, ana, `/c/${busy.id}`, [busy.id])
  const second = await session(browser, ana, `/c/${quiet.id}`, [busy.id])

  // A channel starts on mentions only; muting it from the first session reaches the second.
  await expect(bell(first)).toHaveAccessibleName('Notificaciones: Solo menciones')
  await expect(rowOf(second, busy.name)).not.toHaveAccessibleName(/Silenciado/)
  // Timed from the choice, not from loading the menu's chunk.
  await bell(first).click()
  const muted = first.getByRole('menuitemradio', { name: 'Silenciado' })
  await expect(muted).toBeVisible()
  const chosenAt = Date.now()
  await muted.click()
  await expect(bell(first)).toHaveAccessibleName('Notificaciones: Silenciado')
  await expect(bell(first)).toBeFocused()
  await expect(rowOf(second, busy.name)).toHaveAccessibleName(/Silenciado/, { timeout: 1000 })
  console.log(`O3: muted in the other session after ${Date.now() - chosenAt} ms`)
  await expect(rowOf(first, busy.name)).toHaveAccessibleName(/Silenciado/)
  await rowOf(first, quiet.name).click()
  await expect(first.getByRole('heading', { level: 1, name: quiet.name })).toBeVisible()

  // Messages from someone else: counted in the cache, shown nowhere, left out of the icon badge.
  await sendMessages(beto, busy.id, ['Uno para nadie', 'Dos para nadie'])
  await expect.poll(async () => ((await cachedQuery(second, ['channels', 'mine'])) as { id: string; unread_count: number }[] | undefined)?.find((c) => c.id === busy.id)?.unread_count).toBe(2)
  for (const page of [first, second]) {
    await expect(rowOf(page, busy.name)).not.toHaveAccessibleName(/sin leer|mención/)
    await expect(rowOf(page, busy.name)).toHaveCSS('font-weight', '400')
    expect(await badge(page)).toBe(0)
  }

  // A mention leaves only the quiet dot.
  await sendMessages(beto, busy.id, [`@${ana.username} esto sí es para ti`])
  for (const page of [first, second]) await expect(rowOf(page, busy.name)).toHaveAccessibleName(/Tienes menciones aquí/, { timeout: 1000 })
  await expect(rowOf(second, busy.name)).not.toHaveAccessibleName(/1 mención|sin leer/)

  // The level holds after a reload.
  await second.reload()
  await expect(rowOf(second, busy.name)).toHaveAccessibleName(/Silenciado.*Tienes menciones aquí|Tienes menciones aquí.*Silenciado/)

  // Back to all messages from another device: the true counts show at once in both sessions,
  // the mention apart (ember), the row bold, and the icon badge counts it again.
  const back = await setLevelAs(ana, busy.id, 'all')
  expect(back).toMatchObject({ status: 200, rows: [expect.objectContaining({ notify: 'all' })] })
  for (const page of [first, second]) {
    await expect(rowOf(page, busy.name)).toHaveAccessibleName(/1 mención/, { timeout: 1000 })
    await expect(rowOf(page, busy.name)).not.toHaveAccessibleName(/Silenciado/)
    await expect(rowOf(page, busy.name)).toHaveCSS('font-weight', '600')
    await expect.poll(() => badge(page)).toBe(3)
  }

  // Mentions only shows the same as all messages (the level decides pushes, O4).
  await setLevelAs(ana, busy.id, 'mentions')
  await expect.poll(async () => ((await cachedQuery(second, ['channels', 'mine'])) as { id: string; notify: string }[] | undefined)?.find((c) => c.id === busy.id)?.notify).toBe('mentions')
  for (const page of [first, second]) {
    await expect(rowOf(page, busy.name)).toHaveAccessibleName(/1 mención/)
    await expect(rowOf(page, busy.name)).toHaveCSS('font-weight', '600')
  }
  await rowOf(second, busy.name).click()
  await expect(bell(second)).toHaveAccessibleName('Notificaciones: Solo menciones')
})

test('a direct message starts on all messages; nobody else changes my level, by the app or by a direct request', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('nc'), createActivePerson('nd')])
  const dm = await openDmFor(ana, beto.id)
  await sendMessages(ana, dm, ['Hola'])
  const shared = await freshChannel(beto, 'public', [ana])
  const page = await session(browser, ana, `/c/${dm}`, [dm])
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Todos los mensajes')

  // Beto is the channel's admin: his request for Ana's row is refused by the guard.
  const refused = await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${shared.id}&user_id=eq.${ana.id}`, {
    method: 'PATCH',
    headers: { ...(await headersFor(beto)), Prefer: 'return=representation' },
    body: JSON.stringify({ notify: 'none' }),
  })
  expect(refused.status).toBe(403)
  // In the direct message he is not even shown her row: nothing changes.
  const hidden = await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${dm}&user_id=eq.${ana.id}`, {
    method: 'PATCH',
    headers: { ...(await headersFor(beto)), Prefer: 'return=representation' },
    body: JSON.stringify({ notify: 'none' }),
  })
  expect(hidden.status).toBe(200)
  expect(await hidden.json()).toEqual([])
  await page.getByRole('link', { name: new RegExp(`^${shared.name}`) }).click()
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Solo menciones')
  await page.getByRole('link', { name: new RegExp(`^${beto.displayName}`) }).click()
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Todos los mensajes')
})

test('the keyboard opens the levels, moves through them and chooses; the focus comes back to the bell', async ({ browser }) => {
  const ana = await createActivePerson('ne')
  const { id } = await freshChannel(ana, 'public')
  const page = await session(browser, ana, `/c/${id}`, [id])
  await bell(page).focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('group', { name: 'Notificarme de' })).toBeVisible()
  await expect(menu.getByRole('menuitemradio', { name: 'Solo menciones' })).toHaveAttribute('aria-checked', 'true')
  // Opened from code, Base UI focuses the menu itself; the first arrow reaches the first choice.
  await expect(menu).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitemradio', { name: 'Todos los mensajes' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitemradio', { name: 'Silenciado' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Silenciado')
  await expect(bell(page)).toBeFocused()
  // Escape leaves it as it was.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(bell(page)).toBeFocused()
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Silenciado')
})

test('a refused change puts the old level back and says so; choosing the current level sends nothing', async ({ browser }) => {
  const ana = await createActivePerson('nf')
  const { id } = await freshChannel(ana, 'public')
  const page = await session(browser, ana, `/c/${id}`, [id])
  let writes = 0
  await page.route('**/rest/v1/channel_members*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback()
    writes += 1
    await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'refused' }) })
  })
  await choose(page, 'Solo menciones')
  await expect(page.getByRole('menu')).toBeHidden()
  expect(writes).toBe(0)
  await choose(page, 'Silenciado')
  await expect(page.getByText('No se pudieron cambiar las notificaciones.')).toBeVisible()
  await expect(bell(page)).toHaveAccessibleName('Notificaciones: Solo menciones')
  expect(writes).toBe(1)
})

test('an archived channel has no bell', async ({ browser }) => {
  const ana = await createActivePerson('ng')
  const { id } = await freshChannel(ana, 'public')
  await fetch(`${API_URL}/rest/v1/channels?id=eq.${id}`, { method: 'PATCH', headers: await headersFor(ana), body: JSON.stringify({ archived_at: new Date().toISOString() }) })
  // An archived channel's topic is not joined (it receives nothing): wait only for my own.
  const page = await session(browser, ana, `/c/${id}`, [])
  await expect(page.getByText('Este canal está archivado.')).toBeVisible()
  await expect(bell(page)).toHaveCount(0)
})

for (const width of [360, 1280]) {
  test(`the header and the levels fit at ${width} px in both themes`, async ({ browser }) => {
    const ana = await createActivePerson('nh')
    const { id } = await freshChannel(ana, 'public')
    const page = await session(browser, ana, `/c/${id}`, [id], { width, height: 760 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await bell(page).click()
      const menu = page.getByRole('menu')
      await expect(menu.getByRole('menuitemradio')).toHaveCount(3)
      const box = (await menu.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      // Small buttons are drawn at 36 px; their ::before makes the touch target 44 px (D1).
      for (const button of await page.getByRole('banner').getByRole('button').all()) {
        const target = await button.evaluate((element) => {
          const before = getComputedStyle(element, '::before')
          const inset = before.content === 'none' ? 0 : -(parseFloat(before.top) || 0) - (parseFloat(before.bottom) || 0)
          return element.getBoundingClientRect().height + inset
        })
        expect(target).toBeGreaterThanOrEqual(44)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.screenshot({ path: test.info().outputPath(`notify-${width}-${theme}.png`) })
      await page.keyboard.press('Escape')
    }
  })
}
