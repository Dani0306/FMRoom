import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { CHANNELS, signIn } from './helpers.ts'

// P2: what a phone needs, checked in Chrome's phone emulation (touch, a phone screen). Real
// keyboards, notches, installing, push and the camera are checked by hand on real phones.

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }

/**
 * A visual viewport the test controls, like a phone's when its keyboard opens: only what the app
 * listens to (height, scale, offsetTop and the resize event).
 */
async function phoneWithKeyboard(browser: Browser): Promise<Page> {
  const context = await browser.newContext(PHONE)
  await context.addInitScript(() => {
    const fake = Object.assign(new EventTarget(), { height: innerHeight, width: innerWidth, scale: 1, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0 })
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true })
    ;(window as unknown as { setKeyboard: (height: number) => void }).setKeyboard = (height: number) => {
      fake.height = innerHeight - height
      fake.dispatchEvent(new Event('resize'))
    }
  })
  return context.newPage()
}

const setKeyboard = (page: Page, height: number) =>
  page.evaluate((h) => (window as unknown as { setKeyboard: (height: number) => void }).setKeyboard(h), height)

const box = async (page: Page, selector: Parameters<Page['getByRole']>[0], name: string | RegExp) =>
  (await page.getByRole(selector, { name }).boundingBox())!

test('P2: with the keyboard open, the composer sits right above it and the newest message stays in view', async ({ browser }) => {
  const page = await phoneWithKeyboard(browser)
  await signIn(page, { who: 'beto', next: `/c/${CHANNELS.general}` })
  const composer = page.getByRole('textbox', { name: 'Escribe un mensaje' })
  await expect(composer).toBeVisible()
  const newest = page.getByRole('listitem').filter({ hasText: /\S/ }).last()
  await expect(newest).toBeVisible()

  // A keyboard 336 px tall, as on a 390 × 844 phone: 508 px stay visible.
  await composer.tap()
  await setKeyboard(page, 336)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-height'))).toBe('508px')
  await expect.poll(async () => Math.round((await composer.boundingBox())!.y + (await composer.boundingBox())!.height)).toBeLessThanOrEqual(508)
  const field = (await composer.boundingBox())!
  expect(field.y).toBeGreaterThan(300)
  const last = (await newest.boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual(field.y)
  expect(last.y).toBeGreaterThanOrEqual(0)

  // The keyboard closes: the full height comes back.
  await setKeyboard(page, 0)
  await expect.poll(async () => Math.round((await composer.boundingBox())!.y)).toBeGreaterThan(700)
})

test('P2: a dialog with a field fits above the keyboard', async ({ browser }) => {
  const page = await phoneWithKeyboard(browser)
  await signIn(page, { who: 'beto', next: '/channels' })
  await page.getByRole('button', { name: 'Crear canal' }).tap()
  const dialog = page.getByRole('dialog', { name: 'Crear un canal' })
  await expect(dialog).toBeVisible()
  await setKeyboard(page, 336)
  await expect.poll(async () => {
    const d = (await dialog.boundingBox())!
    return d.y >= 0 && d.y + d.height <= 508
  }).toBe(true)
  const name = (await box(page, 'textbox', 'Nombre'))
  expect(name.y + name.height).toBeLessThanOrEqual(508)
})

test('P2: no field is under 16 px, so an iPhone never zooms when one is pressed', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage()
  const small = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=radio]):not([type=checkbox]), textarea, select')]
        .filter((field) => (field as HTMLElement).offsetParent !== null)
        .map((field) => ({ name: field.getAttribute('aria-label') ?? field.getAttribute('name') ?? field.tagName, size: parseFloat(getComputedStyle(field).fontSize) }))
        .filter((field) => field.size < 16),
    )
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  expect(await small()).toEqual([])

  await signIn(page, { who: 'ana', next: '/channels' })
  for (const path of ['/channels', `/c/${CHANNELS.general}`, '/browse', '/search', '/settings', '/admin']) {
    await page.goto(path)
    await expect(page.locator('h1, h2').filter({ visible: true }).first()).toBeVisible()
    await page.waitForTimeout(300)
    expect({ path, small: await small() }).toEqual({ path, small: [] })
  }
})

test('P2: no screen scrolls sideways on a phone', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage()
  await signIn(page, { who: 'ana', next: '/channels' })
  for (const path of ['/channels', `/c/${CHANNELS.general}`, '/browse', '/tasks', '/search', '/settings', '/admin']) {
    await page.goto(path)
    await expect(page.locator('h1, h2').filter({ visible: true }).first()).toBeVisible()
    await page.waitForTimeout(300)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect({ path, overflow }).toEqual({ path, overflow: 0 })
  }
})

test('P2: the app fills the visible height and leaves room for the notch and home bar', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage()
  await signIn(page, { who: 'beto', next: `/c/${CHANNELS.general}` })
  await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible()
  // The shell is exactly the visible height: the composer ends at the bottom of the screen.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-height'))).toBe('844px')
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-app-shell'))).toBe(true)
  const form = (await page.locator('form').filter({ has: page.getByRole('textbox', { name: 'Escribe un mensaje' }) }).boundingBox())!
  expect(Math.round(form.y + form.height)).toBe(844)
  // Chrome reports no safe-area insets, so what is checked is that the rules are in place.
  const sheetRules = await page.evaluate(() =>
    [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)).filter((text) => text.includes('safe-area-inset')),
  )
  for (const inset of ['left', 'right', 'top', 'bottom']) expect(sheetRules.join('\n')).toContain(`safe-area-inset-${inset}`)
})
