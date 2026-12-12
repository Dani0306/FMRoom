import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, joinedTopic, signInWith } from './helpers.ts'
import { createActivePerson, freshChannel, sendMessages } from './local-stack.ts'

// O1: unread markers, with fresh people and channels. Ana is in two sessions (two windows).
type Person = Awaited<ReturnType<typeof createActivePerson>>
const channels = (page: Page) => page.getByRole('region', { name: 'Canales', exact: true })
const rowOf = (page: Page, name: string) => channels(page).getByRole('link', { name: new RegExp(`^${name}`) })

/** A session on `next`, listening to the conversations' topics and to its own. */
async function session(browser: Browser, person: Person, next: string, watch: string[]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  // The app's icon badge, observed where the browser has none.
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

test('O1: a message raises the count in both sessions within a second; opening it clears both; a reload keeps the counts', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ua'), createActivePerson('ub')])
  const busy = await freshChannel(ana, 'public', [beto])
  const quiet = await freshChannel(ana, 'public')
  const first = await session(browser, ana, `/c/${quiet.id}`, [busy.id])
  const second = await session(browser, ana, `/c/${quiet.id}`, [busy.id])
  await expect(rowOf(first, busy.name)).not.toContainText('sin leer')

  const sentAt = Date.now()
  await sendMessages(beto, busy.id, ['Primero sin leer'])
  for (const page of [first, second]) await expect(rowOf(page, busy.name)).toHaveAccessibleName(/1 mensaje sin leer/, { timeout: 1000 })
  console.log(`O1: the count in both sessions after ${Date.now() - sentAt} ms`)
  await sendMessages(beto, busy.id, ['Segundo sin leer'])
  for (const page of [first, second]) await expect(rowOf(page, busy.name)).toHaveAccessibleName(/2 mensajes sin leer/, { timeout: 1000 })
  await expect.poll(() => first.evaluate(() => (window as unknown as { badge: number | null }).badge)).toBe(2)

  // A reload keeps the counts (asked again, and from the device first).
  await expect.poll(async () => ((await cachedQuery(second, ['channels', 'mine'])) as { id: string; unread_count: number }[] | undefined)?.find((c) => c.id === busy.id)?.unread_count).toBe(2)
  await second.reload()
  await expect(rowOf(second, busy.name)).toHaveAccessibleName(/2 mensajes sin leer/)

  // Opened in the first: "Nuevos" above the first new one; both sessions clear within a second.
  const openedAt = Date.now()
  await rowOf(first, busy.name).click()
  const log = first.getByRole('log')
  await expect(log.getByText('Nuevos')).toBeVisible()
  const items = await log.getByRole('listitem').allInnerTexts()
  const line = items.findIndex((text) => text.trim() === 'Nuevos')
  expect(items[line + 1]).toContain('Primero sin leer')
  for (const page of [first, second]) await expect(rowOf(page, busy.name)).not.toHaveAccessibleName(/sin leer/, { timeout: 1000 })
  console.log(`O1: cleared in both sessions within ${Date.now() - openedAt} ms of the click`)
  await expect.poll(() => second.evaluate(() => (window as unknown as { badge: number | null }).badge)).toBe(0)

  // And a reload keeps it read.
  await second.reload()
  await expect(rowOf(second, busy.name)).toBeVisible()
  await expect(rowOf(second, busy.name)).not.toHaveAccessibleName(/sin leer/)
})

test('my own messages never count; a message arriving in the open conversation is read at once', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('uc'), createActivePerson('ud')])
  const together = await freshChannel(ana, 'public', [beto])
  const elsewhere = await freshChannel(beto, 'public')
  const anaPage = await session(browser, ana, `/c/${together.id}`, [together.id])
  const betoPage = await session(browser, beto, `/c/${elsewhere.id}`, [together.id])

  await anaPage.getByRole('textbox', { name: 'Escribe un mensaje' }).fill('Lo mío no cuenta para mí')
  await anaPage.getByRole('textbox', { name: 'Escribe un mensaje' }).press('Enter')
  await expect(rowOf(betoPage, together.name)).toHaveAccessibleName(/1 mensaje sin leer/, { timeout: 1000 })
  await expect(rowOf(anaPage, together.name)).not.toHaveAccessibleName(/sin leer/)

  // Ana is looking at it: Beto's message is read as it arrives; no count, no "Nuevos".
  await sendMessages(beto, together.id, ['Ana lo ve al llegar'])
  await expect(anaPage.getByRole('log').getByText('Ana lo ve al llegar')).toBeVisible()
  await anaPage.waitForTimeout(500)
  await expect(rowOf(anaPage, together.name)).not.toHaveAccessibleName(/sin leer/)
  await expect(anaPage.getByRole('log').getByText('Nuevos')).toHaveCount(0)
})
