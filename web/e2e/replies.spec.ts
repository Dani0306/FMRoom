import type { Browser, BrowserContextOptions, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages } from './local-stack.ts'

// M5: replies, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const row = (page: Page, text: string) => log(page).getByRole('listitem').filter({ hasText: text })
const suffix = () => Math.random().toString(36).slice(2, 7)

async function openChannel(browser: Browser, person: Person, channelId: string, options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })).newPage()
  const listening = joinedTopic(page, `realtime:channel:${channelId}`)
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await listening
  return page
}

async function reply(page: Page, text: string) {
  await row(page, text).hover()
  await row(page, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Responder' }).click()
}

test('M5: a reply shows its quote in both browsers; deleting or editing the original reaches the quote live', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ra'), createActivePerson('rb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const original = `¿Dónde están los masters? ${suffix()}`
  await sendMessages(beto, id, [original])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)

  await reply(anaPage, original)
  await expect(anaPage.getByText(`Respondiendo a ${beto.displayName}`)).toBeVisible()
  await expect(composer(anaPage)).toBeFocused()
  const answer = `En la carpeta de producción ${suffix()}`
  await composer(anaPage).fill(answer)
  const sentAt = Date.now()
  await composer(anaPage).press('Enter')
  await expect(anaPage.getByText(`Respondiendo a ${beto.displayName}`)).toHaveCount(0)
  for (const page of [anaPage, betoPage]) {
    const quote = row(page, answer).getByRole('button', { name: new RegExp(`^Ir al mensaje de ${beto.displayName}`) })
    await expect(quote).toContainText(original, { timeout: 1000 })
  }
  console.log(`M5: the reply with its quote in the other browser within ${Date.now() - sentAt} ms`)

  // The original is edited, then deleted: the quote follows, in both.
  const headers = await headersFor(beto)
  const found = (await (await fetch(`${API_URL}/rest/v1/messages?select=id&channel_id=eq.${id}&body=eq.${encodeURIComponent(original)}`, { headers })).json()) as { id: string }[]
  const originalId = found[0]!.id
  await fetch(`${API_URL}/rest/v1/messages?id=eq.${originalId}`, { method: 'PATCH', headers, body: JSON.stringify({ body: `${original} (corregido)` }) })
  await expect(row(anaPage, answer)).toContainText('(corregido)', { timeout: 1000 })
  await fetch(`${API_URL}/rest/v1/messages?id=eq.${originalId}`, { method: 'PATCH', headers, body: JSON.stringify({ deleted_at: new Date().toISOString() }) })
  for (const page of [anaPage, betoPage]) await expect(row(page, answer).getByText('Mensaje original eliminado')).toBeVisible({ timeout: 1000 })
  await expect(row(anaPage, answer).getByRole('button', { name: /^Ir al mensaje/ })).toHaveCount(0)
})

test('M5: pressing a quote reaches an original three pages back in one request, focused and marked', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('rc'), createActivePerson('rd')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const original = `El original, muy atrás ${suffix()}`
  const [originalId] = await sendMessages(beto, id, [original])
  await sendMessages(ana, id, Array.from({ length: 160 }, (_, index) => `Después ${index + 1}`))
  await sendMessages(ana, id, ['La respuesta, la más nueva'], { replyTo: originalId! })
  const page = await openChannel(browser, ana, id)
  await expect(row(page, 'La respuesta, la más nueva')).toBeVisible()
  // Not loaded: only its quote is on screen, not its row.
  await expect(log(page).locator(`[data-message-id="${originalId}"]`)).toHaveCount(0)

  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/rest/v1/rpc/channel_messages')) requests.push(new URL(request.url()).pathname.split('/').at(-1)!)
  })
  await row(page, 'La respuesta, la más nueva').getByRole('button', { name: new RegExp(`^Ir al mensaje de ${beto.displayName}`) }).click()
  const target = log(page).locator(`[data-message-id="${originalId}"]`)
  await expect(target).toBeInViewport()
  await expect(target).toBeFocused()
  await expect(target.locator('span[aria-hidden="true"]').first()).toHaveClass(/opacity-100/)
  expect(requests).toEqual(['channel_messages_through'])
  // The mark goes after a moment; scrolling up from here goes on loading older pages.
  await expect(target.locator('span[aria-hidden="true"]').first()).toHaveClass(/opacity-0/, { timeout: 3000 })
})

test('Escape gives up a reply and the draft stays; an archived channel offers no Responder', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('re'), createActivePerson('rf')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const text = `Algo que responder ${suffix()}`
  await sendMessages(beto, id, [text])
  const page = await openChannel(browser, ana, id)
  await composer(page).fill('a medias')
  await reply(page, text)
  await expect(page.getByText(`Respondiendo a ${beto.displayName}`)).toBeVisible()
  await composer(page).press('Escape')
  await expect(page.getByText(`Respondiendo a ${beto.displayName}`)).toHaveCount(0)
  await expect(composer(page)).toHaveValue('a medias')

  const archived = await fetch(`${API_URL}/rest/v1/channels?id=eq.${id}`, { method: 'PATCH', headers: await headersFor(ana), body: JSON.stringify({ archived_at: new Date().toISOString() }) })
  expect(archived.ok).toBe(true)
  await expect(page.getByText('Este canal está archivado.')).toBeVisible({ timeout: 3000 })
  await row(page, text).hover()
  await row(page, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Copiar texto'])
})

for (const width of [360, 1280]) {
  test(`the reply line and a quote fit at ${width} px in both themes; a long original stays within two lines`, async ({ browser }) => {
    const [ana, beto] = await Promise.all([createActivePerson('rg'), createActivePerson('rh')])
    const { id } = await freshChannel(ana, 'public', [beto])
    const [longId] = await sendMessages(beto, id, ['x'.repeat(4000)])
    await sendMessages(ana, id, ['Respondo a lo largo'], { replyTo: longId! })
    const page = await openChannel(browser, ana, id, { viewport: { width, height: 760 } })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      const quote = row(page, 'Respondo a lo largo').getByRole('button', { name: /^Ir al mensaje/ })
      await expect(quote).toBeVisible()
      const text = quote.locator('span.line-clamp-2')
      const lines = await text.evaluate((element) => element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight))
      expect(lines).toBeLessThanOrEqual(2.01)
      await row(page, 'Respondo a lo largo').hover()
      await row(page, 'Respondo a lo largo').getByRole('button', { name: 'Acciones del mensaje' }).click()
      await page.getByRole('menu').getByRole('menuitem', { name: 'Responder' }).click()
      await expect(page.getByText(`Respondiendo a ${ana.displayName}`)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.waitForTimeout(300)
      await page.screenshot({ path: test.info().outputPath(`reply-${width}-${theme}.png`) })
      await composer(page).press('Escape')
    }
  })
}
