import { type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, CHANNELS, signIn } from './helpers.ts'

// Runs against the production build (`npm run preview`): the service worker exists only there.

/** Signs in, then reloads once so the service worker controls the page. */
async function signInUnderWorker(page: Page) {
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  // The cache is written to the device about once a second: wait until the sidebar is in it.
  await expect.poll(() => cachedQuery(page, ['channels', 'mine'])).toBeTruthy()
}

test('the built app opens a second time with the network off', async ({ page, context }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })

  await signInUnderWorker(page)
  expect(problems).toEqual([])

  await context.setOffline(true)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()

  // The sidebar paints from the device: the seeded channels are there with the network off (C2).
  const sidebar = page.getByRole('navigation', { name: 'Tus canales' })
  await expect(sidebar.getByRole('link', { name: 'general' })).toBeVisible()
  // How long the list took to paint from the device after the reload (recorded in the log).
  const paintedAt = await page.evaluate(() => Math.round(performance.now()))
  console.log(`sidebar from the device, network off: visible ${paintedAt} ms after navigation start`)
  await expect(sidebar.getByRole('link', { name: 'produccion' })).toBeVisible()

  // Any address of the app opens offline, including a channel never opened on this device.
  await page.goto(`/c/${CHANNELS.produccion}`)
  await expect(page.getByRole('heading', { level: 1, name: 'produccion' })).toBeVisible()

  await context.setOffline(false)
})

test('offline with an expired token, the app opens instead of asking to sign in', async ({ page, context }) => {
  await signInUnderWorker(page)

  // Age the stored session past its expiry, as after a weekend with the phone off.
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('fmroom-auth') ?? 'null')
    if (!stored) throw new Error('no stored session')
    stored.expires_at = Math.floor(Date.now() / 1000) - 3600
    localStorage.setItem('fmroom-auth', JSON.stringify(stored))
  })
  await context.setOffline(true)

  await page.goto(`/c/${CHANNELS.general}`)
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()
  await expect(page).not.toHaveURL(/\/login/)

  await context.setOffline(false)
})

test('the built app has a manifest an installer accepts', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest')
  expect(response.ok()).toBe(true)
  const manifest = await response.json()

  expect(manifest).toMatchObject({ name: 'FMRoom', display: 'standalone', start_url: '/' })
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).ok(), icon.src).toBe(true)
  }
})

test('/design-system is not part of the production build', async ({ page }) => {
  await page.goto('/design-system')
  await expect(page.getByRole('heading', { level: 1, name: 'Esta página no existe.' })).toBeVisible()
  await expect(page.getByText('Design system')).toHaveCount(0)
})
