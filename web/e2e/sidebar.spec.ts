import { type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { CHANNELS, joinedTopic, PEOPLE, signIn } from './helpers.ts'
import { API_URL, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

// One test adds Beto to direccion and another expects him absent: one at a time.
test.describe.configure({ mode: 'serial' })

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
const channelLinks = (page: Page) => sidebar(page).getByRole('region', { name: 'Canales', exact: true }).getByRole('link')

test('C2: the seeded channels show, from one request', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, { who: 'ana', next: `/c/${CHANNELS.general}` })
  // By last activity: direccion has no message (its join time counts), produccion's newest is
  // 2 hours old, general's 46 hours (supabase/seed.sql).
  await expect(channelLinks(page)).toHaveText(['direccion, Privado', 'produccion', 'general'])
  const directMessages = sidebar(page).getByRole('region', { name: 'Mensajes directos' }).getByRole('link')
  await expect(directMessages).toHaveCount(1)
  await expect(directMessages).toHaveAccessibleName('Beto')

  // Budget 8: opening the app asks for the sidebar once.
  const sidebarRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/rest/v1/rpc/my_channels')) sidebarRequests.push(request.url())
  })
  await page.reload()
  await expect(channelLinks(page)).toHaveCount(3)
  await page.waitForTimeout(1500)
  expect(sidebarRequests).toHaveLength(1)
})

test('from 768 px: both panes, the current channel marked', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, { who: 'beto', next: `/c/${CHANNELS.produccion}` })
  await expect(page.getByRole('heading', { level: 1, name: 'produccion' })).toBeVisible()
  await expect(sidebar(page)).toBeVisible()
  await expect(sidebar(page).getByRole('link', { name: 'produccion' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: 'Volver a tus canales' })).toBeHidden()
  // /channels is a phone's list: here it opens the last channel.
  await page.goto('/channels')
  await expect(page).toHaveURL(new RegExp(`/c/${CHANNELS.produccion}$`))
})

test('on a phone: the list, one channel at a time, and the way back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await signIn(page, { who: 'beto', next: '/channels' })
  await expect(sidebar(page)).toBeVisible()
  await sidebar(page).getByRole('link', { name: 'general' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()
  await expect(sidebar(page)).toBeHidden()
  await page.getByRole('link', { name: 'Volver a tus canales' }).click()
  await expect(page).toHaveURL(/\/channels$/)
  await expect(sidebar(page)).toBeVisible()
  // After sign-in, or at /, the last channel opens.
  await page.goto('/')
  await expect(page).toHaveURL(new RegExp(`/c/${CHANNELS.general}$`))
  // Other pages have the way back too.
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Volver a tus canales' }).click()
  await expect(page).toHaveURL(/\/channels$/)
})

test('a private channel: its lock for a member, nothing for anyone else', async ({ browser }) => {
  const caro = await (await browser.newContext()).newPage()
  await signIn(caro, { who: 'caro', next: `/c/${CHANNELS.direccion}` })
  await expect(caro.getByRole('heading', { level: 1, name: 'direccion' })).toBeVisible()
  await expect(caro.getByRole('img', { name: 'Privado' })).toBeVisible()

  const beto = await (await browser.newContext()).newPage()
  await signIn(beto, { who: 'beto', next: `/c/${CHANNELS.general}` })
  await expect(channelLinks(beto)).toHaveText(['produccion', 'general'])
  await beto.goto(`/c/${CHANNELS.direccion}`)
  await expect(beto.getByText('Este canal no existe o no estás en él.')).toBeVisible()
  await beto.getByRole('main').getByRole('link', { name: 'Explorar canales' }).click()
  await expect(beto).toHaveURL(/\/browse$/)
})

test('added to a channel elsewhere, it appears without a reload; removed, it goes', async ({ page }) => {
  const listening = joinedTopic(page, 'realtime:user:22222222')
  await signIn(page, { who: 'beto', next: `/c/${CHANNELS.general}` })
  await expect(channelLinks(page)).toHaveText(['produccion', 'general'])
  await listening

  const ana = await tokenFor(PEOPLE.ana)
  const betoId = '22222222-2222-4222-8222-222222222222'
  const headers = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' }
  const added = await fetch(`${API_URL}/rest/v1/channel_members`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ channel_id: CHANNELS.direccion, user_id: betoId }),
  })
  expect(added.status).toBe(201)
  try {
    await expect(sidebar(page).getByRole('link', { name: /^direccion\b/ })).toBeVisible({ timeout: 3000 })
  } finally {
    const removed = await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${CHANNELS.direccion}&user_id=eq.${betoId}`, {
      method: 'DELETE',
      headers,
    })
    expect(removed.status).toBe(204)
  }
  await expect(sidebar(page).getByRole('link', { name: /^direccion\b/ })).toHaveCount(0, { timeout: 3000 })
})

test('the sidebar filter finds a channel without its accents and offers a message search', async ({ page }) => {
  await signIn(page, { who: 'ana', next: `/c/${CHANNELS.general}` })
  await sidebar(page).getByRole('searchbox', { name: 'Buscar' }).fill('PRODUCCIÓN')
  await expect(channelLinks(page)).toHaveText(['produccion'])
  await sidebar(page).getByRole('link', { name: 'Buscar «PRODUCCIÓN» en los mensajes' }).click()
  await expect(page).toHaveURL(/\/search\?q=PRODUCCI/)
})

for (const width of [360, 1280]) {
  test(`no sideways scroll at ${width} px, in both themes`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 })
    await signIn(page, { who: 'ana', next: '/settings' })
    for (const theme of ['Claro', 'Oscuro']) {
      await page.goto('/settings')
      await page.getByRole('radio', { name: theme }).check()
      for (const path of [`/c/${CHANNELS.general}`, '/channels']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 }).or(sidebar(page)).first()).toBeVisible()
        await page.waitForTimeout(400)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow).toBe(0)
        await page.screenshot({ path: testInfo.outputPath(`${path === '/channels' ? 'list' : 'channel'}-${width}-${theme}.png`) })
      }
    }
  })
}
