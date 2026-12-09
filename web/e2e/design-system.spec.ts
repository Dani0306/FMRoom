import { expect, test } from '@playwright/test'
import { signIn } from './helpers.ts'

test('the theme choice applies at once, survives a reload, and paints first time', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await signIn(page)
  await page.goto('/settings')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'light')

  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  const background = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  // The dark page sits one step above forge black (#131316); the shell keeps #0B0B0D.
  expect(background).toBe('rgb(19, 19, 22)')

  // The inline script sets the theme before any app code runs: read it at the first moment.
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive') {
        ;(window as unknown as { firstTheme?: string }).firstTheme = document.documentElement.dataset.theme
      }
    })
  })
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => (window as unknown as { firstTheme?: string }).firstTheme)).toBe('dark')

  // Back to the device's setting, which follows the system.
  await page.getByRole('radio', { name: 'Como el dispositivo' }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'dark')
})

for (const width of [360, 1280]) {
  test(`/design-system shows both themes with no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    const problems: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
    })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/design-system')

    await expect(page.getByRole('heading', { level: 1, name: 'Light' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Dark' })).toBeVisible()
    // Every color's measured contrast passes.
    await expect(page.getByRole('img', { name: 'fails' })).toHaveCount(0)
    await expect(page.getByRole('img', { name: 'passes' }).first()).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    expect(problems).toEqual([])

    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme })
      await page.screenshot({ path: testInfo.outputPath(`design-system-${width}-${theme}.png`), fullPage: true })
    }
  })
}

test('overlays open, take focus, and give it back', async ({ page }) => {
  await page.goto('/design-system')
  const panel = page.locator('div[data-theme="light"]').first()

  const dialogTrigger = panel.getByRole('button', { name: 'Diálogo' })
  await dialogTrigger.click()
  const dialog = page.getByRole('dialog', { name: '¿Eliminar este mensaje?' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(dialogTrigger).toBeFocused()

  await panel.getByRole('button', { name: 'Acciones del mensaje' }).click()
  await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toBeVisible()
  await page.keyboard.press('Escape')

  await panel.getByRole('button', { name: 'Aviso de error' }).click()
  await expect(page.getByText('No se pudo enviar')).toBeVisible()
})
