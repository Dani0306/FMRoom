import { expect, test } from '@playwright/test'

// Runs against the production build (`npm run preview`): the service worker exists only there.

test('the built app opens a second time with the network off', async ({ page, context }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })

  // First visit, online: the worker installs and precaches the app.
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  // A page is controlled by the worker from its next load.
  await page.reload()
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  expect(problems).toEqual([])

  await context.setOffline(true)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()

  // Any address of the app opens offline, including one never visited.
  await page.goto('/c/anything')
  await expect(page.getByRole('heading', { level: 1, name: 'Canal' })).toBeVisible()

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
