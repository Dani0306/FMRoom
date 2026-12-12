import { chromium, type Browser, type Locator, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { createActivePerson, freshChannel, pngBuffer } from './local-stack.ts'

// Definition of done 25 (P3): the whole flow on a desktop with the keyboard alone. Not one click:
// Tab, Shift+Tab, Enter, the arrow keys and typing. Sign in, open a channel, send text, a picture
// and a voice note, make a task from a message, search and open the result. The voice note needs
// Chrome's fake microphone, so the test runs in a Chrome launched with it (as e2e/voice.spec.ts).

let microphone: Browser
test.beforeAll(async () => {
  microphone = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
})
test.afterAll(async () => microphone.close())

const isFocused = (target: Locator) => target.evaluate((element) => element === document.activeElement || element.contains(document.activeElement)).catch(() => false)

/** Tabs forward until `target` has the focus, as a person would; fails after `limit` presses. */
async function tabTo(page: Page, target: Locator, limit = 150) {
  for (let press = 0; press < limit; press++) {
    if (await isFocused(target)) return
    await page.keyboard.press('Tab')
  }
  throw new Error(`Tab never reached ${target}`)
}

test('DoD 25: the whole flow with the keyboard alone, on a desktop', async () => {
  test.setTimeout(120_000)
  const person = await createActivePerson('keys')
  const channel = await freshChannel(person, 'public')
  const context = await microphone.newContext({ viewport: { width: 1280, height: 900 }, baseURL: 'http://localhost:5173' })
  await context.grantPermissions(['microphone'], { origin: 'http://localhost:5173' })
  const page = await context.newPage()
  const log = page.getByRole('log')
  const word = `teclado${Date.now().toString(36)}`

  // Sign in.
  await page.goto('/login')
  await tabTo(page, page.getByLabel('Usuario'))
  await page.keyboard.type(person.username)
  await page.keyboard.press('Tab')
  await page.keyboard.type(person.password)
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/\/login/)

  // Open the channel from the sidebar.
  await tabTo(page, page.getByRole('navigation', { name: 'Tus canales' }).getByRole('link', { name: channel.name }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: channel.name })).toBeVisible()

  // Text.
  const field = page.getByRole('textbox', { name: 'Escribe un mensaje' })
  await tabTo(page, field)
  await page.keyboard.type(`Hola con el ${word}`)
  await page.keyboard.press('Enter')
  await expect(log.getByText(`Hola con el ${word}`, { exact: true })).toBeVisible()

  // A picture: the paperclip opens its menu on Enter (037), and "Foto o video" the device's picker.
  await tabTo(page, page.getByRole('button', { name: 'Adjuntar archivos' }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: /Foto o video/ })).toBeFocused()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: await pngBuffer(800, 600) })
  await tabTo(page, field)
  await page.keyboard.type('Una foto')
  await page.keyboard.press('Enter')
  await expect(log.getByRole('listitem').filter({ hasText: 'Una foto' }).getByRole('button', { name: /foto/i })).toBeVisible({ timeout: 15_000 })

  // A voice note.
  await tabTo(page, page.getByRole('button', { name: 'Grabar nota de voz' }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('timer')).toContainText('Grabando')
  await page.waitForTimeout(1500)
  await tabTo(page, page.getByRole('button', { name: 'Enviar nota de voz' }))
  await page.keyboard.press('Enter')
  await expect(log.getByRole('slider', { name: 'Posición en la nota de voz' })).toBeVisible({ timeout: 15_000 })

  // A task from the first message: its actions, then Crear tarea, then the form's button.
  const first = log.getByRole('listitem').filter({ hasText: `Hola con el ${word}` })
  await tabTo(page, first.getByRole('button', { name: 'Acciones del mensaje' }))
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  for (let press = 0; press < 10 && !(await isFocused(menu.getByRole('menuitem', { name: 'Crear tarea' }))); press++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog', { name: channel.name })
  await expect(panel.getByRole('textbox', { name: 'Tarea', exact: true })).toHaveValue(`Hola con el ${word}`)
  await tabTo(page, panel.getByRole('button', { name: 'Crear tarea' }))
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('listitem').filter({ hasText: `Hola con el ${word}` })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()

  // Search, from the sidebar's field, and open the result.
  await tabTo(page, page.getByRole('searchbox', { name: 'Buscar' }))
  await page.keyboard.type(word)
  await tabTo(page, page.getByRole('link', { name: `Buscar «${word}» en los mensajes` }))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/search\?/)
  const result = page.getByRole('main').getByRole('link').filter({ hasText: word }).first()
  await expect(result).toBeVisible()
  await tabTo(page, result)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/c/${channel.id}`))
  await expect(log.getByText(`Hola con el ${word}`, { exact: true })).toBeVisible()
  await context.close()
})
