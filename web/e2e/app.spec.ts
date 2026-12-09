import { expect, test } from '@playwright/test'

test('the app shows its heading with a clean console', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })

  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'FMRoom' })).toBeVisible()
  expect(problems).toEqual([])
})

for (const width of [360, 1280]) {
  test(`no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'FMRoom' })).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)

    await page.screenshot({ path: testInfo.outputPath(`${width}.png`) })
  })
}
