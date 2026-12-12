import { type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, countMessages, createActivePerson, freshChannel, headersFor, sendMessages, tokenFor } from './local-stack.ts'

type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const suffix = () => Math.random().toString(36).slice(2, 7)

/** Signs someone in on a channel and waits until their socket has joined its topic. */
async function openChannel(browser: Browser, person: Person, channelId: string, options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })).newPage()
  const listening = joinedTopic(page, `realtime:channel:${channelId}`)
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await listening
  return page
}

test('M2: two browsers exchange messages that appear in the other within a second, and my own is on screen at once', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('xa'), createActivePerson('xb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)
  // Not empty since C6: adding Beto left its line.
  await expect(log(anaPage).getByText(`${ana.displayName} agregó a ${beto.displayName} al canal`)).toBeVisible()

  for (const [from, to, text] of [
    [anaPage, betoPage, `Hola Beto ${suffix()}`],
    [betoPage, anaPage, `Hola Ana ${suffix()}`],
  ] as const) {
    await composer(from).fill(text)
    // Budget 6, measured in the page: from Enter to the text in the list.
    const shownIn = from.evaluate(
      (wanted) =>
        new Promise<number>((resolve) => {
          const start = performance.now()
          const check = () => (document.querySelector('[role=log]')?.textContent?.includes(wanted) ? resolve(performance.now() - start) : requestAnimationFrame(check))
          requestAnimationFrame(check)
        }),
      text,
    )
    let sentAt = 0
    const confirmed = from.waitForResponse((response) => response.url().includes('/rpc/send_message')).then(() => Date.now() - sentAt)
    sentAt = Date.now()
    await composer(from).press('Enter')
    const shownAfter = await shownIn
    const confirmedAfter = await confirmed
    await expect(log(to).getByText(text)).toBeVisible({ timeout: 1000 })
    const arrivedAfter = Date.now() - sentAt
    console.log(`budget 6: on screen ${Math.round(shownAfter)} ms after Enter; confirmed ${confirmedAfter} ms after Enter; in the other browser after ${arrivedAfter} ms`)
    expect(confirmedAfter).toBeLessThan(600)
    expect(shownAfter).toBeLessThan(50)
    expect(arrivedAfter).toBeLessThan(1000)
    await expect(composer(from)).toHaveValue('')
  }
})

test('a send the server refuses shows "No enviado"; Reintentar sends it exactly once; Descartar drops another', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ra'), createActivePerson('rb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const page = await openChannel(browser, ana, id)
  await page.route('**/rest/v1/rpc/send_message', (route) => route.abort('failed'))
  const text = `Reintento ${suffix()}`
  await composer(page).fill(text)
  await composer(page).press('Enter')
  const row = log(page).getByRole('listitem').filter({ hasText: text })
  await expect(row.getByText('No enviado')).toBeVisible()
  const dropped = `Descartado ${suffix()}`
  await composer(page).fill(dropped)
  await composer(page).press('Enter')
  await expect(log(page).getByRole('listitem').filter({ hasText: dropped }).getByText('No enviado')).toBeVisible()

  await page.unroute('**/rest/v1/rpc/send_message')
  await row.getByRole('button', { name: 'Reintentar' }).click()
  await expect(row.getByText('No enviado')).toHaveCount(0)
  await log(page).getByRole('listitem').filter({ hasText: dropped }).getByRole('button', { name: 'Descartar' }).click()
  await expect(log(page).getByText(dropped)).toHaveCount(0)
  await expect.poll(() => countMessages(ana, id, text)).toBe(1)
  expect(await countMessages(ana, id, dropped)).toBe(0)
})

test("a name changed elsewhere shows on that person's messages live; a removed person's messages stay, marked", async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('na'), createActivePerson('nb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  await sendMessages(beto, id, ['Primero de Beto'])
  const page = await openChannel(browser, ana, id)
  await expect(log(page).getByText(beto.displayName, { exact: true })).toBeVisible()
  const renamed = `Beto nuevo ${suffix()}`
  await fetch(`${API_URL}/rest/v1/profiles?id=eq.${beto.id}`, { method: 'PATCH', headers: await headersFor(beto), body: JSON.stringify({ display_name: renamed }) })
  await expect(log(page).getByText(renamed, { exact: true })).toBeVisible({ timeout: 3000 })

  const adminToken = await tokenFor('ana@users.fmroom.invalid')
  const removed = await fetch(`${API_URL}/functions/v1/remove-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: beto.id }),
  })
  expect(removed.status).toBe(200)
  await expect(log(page).getByRole('listitem').filter({ hasText: 'Primero de Beto' }).getByText('Antiguo miembro')).toBeVisible({ timeout: 3000 })
})

test('a link opens in a new tab and markup stays text; a word of 4,000 characters fits', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('la')])
  const { id } = await freshChannel(ana, 'public')
  await sendMessages(ana, id, ['mira https://forestmr.com y <b>hola</b>', 'x'.repeat(4000)])
  for (const width of [360, 1280]) {
    const page = await openChannel(browser, ana, id, { viewport: { width, height: 800 } })
    const link = log(page).getByRole('link', { name: 'https://forestmr.com' })
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(log(page).getByText('y <b>hola</b>')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    const logBox = await log(page).boundingBox()
    expect(await log(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    expect(logBox!.width).toBeLessThanOrEqual(width)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await expect(log(page).getByText('y <b>hola</b>')).toBeVisible()
      await page.waitForTimeout(300)
      await page.screenshot({ path: test.info().outputPath(`conversation-${width}-${theme}.png`) })
    }
  }
})

test('on a phone Enter breaks the line and the button sends; the draft stays while I look elsewhere', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('pa')])
  const { id } = await freshChannel(ana, 'public')
  const page = await openChannel(browser, ana, id, { viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true })
  await composer(page).click()
  await composer(page).pressSequentially('uno')
  await composer(page).press('Enter')
  await composer(page).pressSequentially('dos')
  await expect(composer(page)).toHaveValue('uno\ndos')
  await page.goto('/browse')
  await page.goto(`/c/${id}`)
  await expect(composer(page)).toHaveValue('uno\ndos')
  await page.getByRole('button', { name: 'Enviar' }).click()
  await expect(log(page).getByText(/uno\s*dos/)).toBeVisible()
  await expect(composer(page)).toHaveValue('')
})

test('"Mensajes nuevos" appears when someone writes while I read further up, and takes me down', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ua'), createActivePerson('ub')])
  const { id } = await freshChannel(ana, 'public', [beto])
  await sendMessages(beto, id, Array.from({ length: 40 }, (_, index) => `Mensaje ${index + 1}`))
  const page = await openChannel(browser, ana, id, { viewport: { width: 1280, height: 600 } })
  await expect(log(page).getByText('Mensaje 40', { exact: true })).toBeVisible()
  await log(page).evaluate((element) => {
    element.scrollTop = 0
  })
  await sendMessages(beto, id, ['Algo nuevo'])
  const control = page.getByRole('button', { name: 'Mensajes nuevos' })
  await expect(control).toBeVisible({ timeout: 3000 })
  await control.click()
  await expect(log(page).getByText('Algo nuevo')).toBeInViewport()
  await expect(control).toHaveCount(0)
})
