import { type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { CHANNELS, isApiRead, joinedTopic, signIn, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
const suffix = () => Math.random().toString(36).slice(2, 7)

/** A public channel made by `email` through the API, as the app makes it (its own id, no RETURNING). */
async function publicChannel(email: string, password: string, name: string, topic: string | null = null) {
  const token = await tokenFor(email, password)
  const id = crypto.randomUUID()
  const response = await fetch(`${API_URL}/rest/v1/channels`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, kind: 'public', name, topic }),
  })
  expect(response.status).toBe(201)
  return id
}

test('C4: someone joins from Browse; it is in their sidebar at once and the member count rises for the first person', async ({ browser }) => {
  const first = await createActivePerson('first')
  const second = await createActivePerson('second')
  const name = `Ensayos ${suffix()}`
  const id = await publicChannel(first.email, first.password, name, 'Horarios del estudio')

  const firstPage = await (await browser.newContext()).newPage()
  const listening = joinedTopic(firstPage, `realtime:channel:${id}`)
  await signInWith(firstPage, { ...first, next: `/c/${id}` })
  await expect(firstPage.getByRole('heading', { level: 1, name })).toBeVisible()
  await expect(firstPage.getByRole('banner').getByText('1 miembro')).toBeVisible()
  await listening

  const secondPage = await (await browser.newContext()).newPage()
  await signInWith(secondPage, { ...second, next: '/browse' })
  await secondPage.getByRole('searchbox', { name: 'Filtrar canales' }).fill(name.toUpperCase())
  const row = secondPage.getByRole('listitem').filter({ hasText: name })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Horarios del estudio')
  await expect(row).toContainText('1 miembro')
  await row.getByRole('button', { name: `Unirse a ${name}` }).click()

  await expect(secondPage).toHaveURL(new RegExp(`/c/${id}$`))
  await expect(secondPage.getByRole('heading', { level: 1, name })).toBeFocused()
  await expect(sidebar(secondPage).getByRole('link', { name })).toBeVisible()
  await expect(secondPage.getByRole('banner').getByText('2 miembros')).toBeVisible()

  // The first person, without a reload.
  await expect(firstPage.getByRole('banner').getByText('2 miembros')).toBeVisible({ timeout: 3000 })

  // And it has left the second person's Browse.
  await secondPage.goto('/browse')
  await secondPage.getByRole('searchbox', { name: 'Filtrar canales' }).fill(name)
  await expect(secondPage.getByText('Nada coincide.')).toBeVisible()
})

test('Browse offers public channels I am not in, and nothing private', async ({ page }) => {
  await signIn(page, { who: 'caro', next: '/browse' })
  const list = page.getByRole('main').getByRole('list')
  const produccion = list.getByRole('listitem').filter({ hasText: /^produccion/ })
  await expect(produccion).toContainText('Mezclas y masters')
  await expect(produccion).toContainText('2 miembros')
  await expect(list.getByRole('listitem').filter({ hasText: /^general/ })).toHaveCount(0)
  await expect(list.getByRole('listitem').filter({ hasText: /^direccion/ })).toHaveCount(0)
})

test('opening a channel is one read, its newest page (budget 8: no member request; writes after it is shown are not counted)', async ({ page }) => {
  await signIn(page, { who: 'ana', next: `/c/${CHANNELS.general}` })
  await expect(page.getByRole('banner').getByText(/miembros/)).toBeVisible()
  const asked: string[] = []
  page.on('request', (request) => {
    if (isApiRead(request)) asked.push(request.url())
  })
  await sidebar(page).getByRole('link', { name: 'produccion' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'produccion' })).toBeVisible()
  await expect(page.getByRole('banner').getByText('2 miembros')).toBeVisible()
  await page.waitForTimeout(1000)
  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('/rest/v1/rpc/channel_messages')
})

for (const width of [360, 1280]) {
  test(`Browse fits a long name and topic at ${width} px, in both themes`, async ({ browser }, testInfo) => {
    const maker = await createActivePerson('long')
    const longName = `Canal con un nombre muy largo ${suffix()} para probar`.slice(0, 50)
    await publicChannel(maker.email, maker.password, longName, 'Un tema que no termina nunca '.repeat(8).slice(0, 250))
    const viewer = await createActivePerson('viewer')
    const page = await (await browser.newContext()).newPage()
    await page.setViewportSize({ width, height: 900 })
    await signInWith(page, { ...viewer, next: '/browse' })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await page.getByRole('searchbox', { name: 'Filtrar canales' }).fill(longName)
      const row = page.getByRole('listitem').filter({ hasText: longName })
      await expect(row.getByRole('button', { name: /^Unirse a/ })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBe(0)
      const button = await row.getByRole('button', { name: /^Unirse a/ }).boundingBox()
      expect(button!.x + button!.width).toBeLessThanOrEqual(width)
      await page.getByRole('searchbox', { name: 'Filtrar canales' }).fill('')
      await page.waitForTimeout(300)
      await page.screenshot({ path: testInfo.outputPath(`browse-${width}-${theme}.png`) })
    }
  })
}
