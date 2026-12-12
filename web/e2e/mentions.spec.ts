import type { Browser, BrowserContextOptions, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor } from './local-stack.ts'

// O2: @mentions, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const rowOf = (page: Page, name: string) => page.getByRole('region', { name: 'Canales', exact: true }).getByRole('link', { name: new RegExp(`^${name}`) })
const message = (page: Page, text: string) => page.getByRole('log').getByRole('listitem').filter({ hasText: text })

async function openChannel(browser: Browser, person: Person, channelId: string, watch: string[] = [channelId], options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })).newPage()
  const ready = Promise.all(watch.map((id) => joinedTopic(page, `realtime:channel:${id}`)))
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await ready
  return page
}

test('O2: a mention chosen from the list shows the mention count in the other browser; opening shows an ember chip; a hand-crafted mention is refused', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ma'), createActivePerson('mb')])
  const together = await freshChannel(ana, 'public', [beto])
  const elsewhere = await freshChannel(beto, 'public')
  const anaPage = await openChannel(browser, ana, together.id)
  const betoPage = await openChannel(browser, beto, elsewhere.id, [together.id])

  // Ana: @ and the start of Beto's username, then ↓/Enter from the list.
  await composer(anaPage).fill('Revisa esto ')
  await composer(anaPage).pressSequentially(`@${beto.username.slice(0, 5)}`)
  const list = anaPage.getByRole('listbox', { name: 'Personas para mencionar' })
  await expect(list.getByRole('option')).toHaveText([new RegExp(beto.displayName)])
  await composer(anaPage).press('Enter')
  await expect(composer(anaPage)).toHaveValue(`Revisa esto @${beto.username} `)
  await composer(anaPage).pressSequentially('por favor')
  const sentAt = Date.now()
  await composer(anaPage).press('Enter')

  // Beto, elsewhere: the mention count, within a second.
  await expect(rowOf(betoPage, together.name)).toHaveAccessibleName(/1 mención/, { timeout: 1000 })
  console.log(`O2: the mention count in the other browser after ${Date.now() - sentAt} ms`)
  await rowOf(betoPage, together.name).click()
  await expect(message(betoPage, 'por favor').getByText(`@${beto.username}`)).toHaveClass(/bg-attention/)
  await expect(rowOf(betoPage, together.name)).not.toHaveAccessibleName(/mención|sin leer/, { timeout: 2000 })
  // In Ana's view it is someone else's mention: a quiet chip.
  await expect(message(anaPage, 'por favor').getByText(`@${beto.username}`)).toHaveClass(/bg-surface-selected/)

  // A hand-crafted mention row, with Ana's own token: refused.
  const [stored] = (await (await fetch(`${API_URL}/rest/v1/messages?select=id&channel_id=eq.${together.id}`, { headers: await headersFor(ana) })).json()) as { id: string }[]
  const forged = await fetch(`${API_URL}/rest/v1/mentions`, {
    method: 'POST',
    headers: await headersFor(ana),
    body: JSON.stringify({ message_id: stored!.id, channel_id: together.id, user_id: ana.id, created_at: new Date().toISOString() }),
  })
  expect(forged.ok).toBe(false)
  expect([401, 403]).toContain(forged.status)
})

test("a member's name typed whole is a mention; a non-member's stays text; an edit taking it out removes the chip live", async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('mc'), createActivePerson('md'), createActivePerson('me')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)

  await composer(anaPage).fill(`Hola @${beto.username} y @${caro.username} `)
  await composer(anaPage).pressSequentially('cómo van')
  await composer(anaPage).press('Enter')
  await expect(message(betoPage, 'cómo van').getByText(`@${beto.username}`)).toHaveClass(/bg-attention/)
  // Caro is not a member: only Beto's name became a chip.
  await expect(message(betoPage, 'cómo van').locator('span', { hasText: /^@/ })).toHaveCount(1)
  await expect(message(betoPage, 'cómo van')).toContainText(`@${caro.username}`)

  // Ana edits the mention out: Beto's chip goes, live.
  const row = message(anaPage, 'cómo van')
  await row.hover()
  await row.getByRole('button', { name: 'Acciones del mensaje' }).click()
  await anaPage.getByRole('menuitem', { name: 'Editar' }).click()
  await composer(anaPage).fill('Hola a todos, cómo van')
  await composer(anaPage).press('Enter')
  await expect(message(betoPage, 'Hola a todos')).toBeVisible({ timeout: 2000 })
  await expect(message(betoPage, 'Hola a todos').locator('.bg-attention')).toHaveCount(0)
})

for (const width of [360, 1280]) {
  test(`the @ list fits at ${width} px in both themes`, async ({ browser }) => {
    const [ana, beto] = await Promise.all([createActivePerson('mf'), createActivePerson('mg')])
    const { id } = await freshChannel(ana, 'public', [beto])
    const page = await openChannel(browser, ana, id, [id], { viewport: { width, height: 760 } })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await composer(page).pressSequentially('@')
      const list = page.getByRole('listbox', { name: 'Personas para mencionar' })
      await expect(list.getByRole('option')).toHaveText([new RegExp(beto.displayName)])
      const box = (await list.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.screenshot({ path: test.info().outputPath(`mentions-${width}-${theme}.png`) })
      await composer(page).press('Escape')
      await composer(page).fill('')
    }
  })
}
