import { expect, test } from './fixtures.ts'
import { CHANNELS, signIn, signInWith } from './helpers.ts'
import { createActivePerson } from './local-stack.ts'

test('/ goes to Browse while there is no last channel, with a clean console', async ({ page }) => {
  await signIn(page)
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })

  await page.goto('/')

  await expect(page).toHaveURL(/\/browse$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  expect(problems).toEqual([])
})

test('/ goes back to the last channel opened', async ({ page }) => {
  await signIn(page)
  await page.goto(`/c/${CHANNELS.produccion}`)
  await expect(page.getByRole('heading', { level: 1, name: 'produccion' })).toBeVisible()

  await page.goto('/')

  await expect(page).toHaveURL(new RegExp(`/c/${CHANNELS.produccion}$`))
})

test('the language switch changes a label and is remembered', async ({ page }) => {
  // The language is saved in the profile (A5): a fresh person, so the seeded ones stay in Spanish.
  const person = await createActivePerson('language')
  await signInWith(page, { email: person.email, password: person.password, next: '/settings' })
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')

  // Saved to the profile, which wins when the app opens: the reload waits for the save, or under
  // load it can cut the save off and come back in Spanish (seen once in M7's full runs).
  const saved = page.waitForResponse((response) => response.url().includes('/rest/v1/profiles') && response.request().method() === 'PATCH')
  await page.getByRole('radio', { name: 'English' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked()
  expect((await saved).ok()).toBe(true)

  await page.reload()

  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

for (const width of [360, 1280]) {
  test(`no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 })
    await signIn(page)
    await page.goto('/settings')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)

    await page.screenshot({ path: testInfo.outputPath(`${width}.png`) })
  })
}
