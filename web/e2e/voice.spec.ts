import { chromium, type Browser, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { createActivePerson, freshChannel, sql } from './local-stack.ts'

// M7: voice notes, with fresh people and channels. Recording runs in a second Chrome with its fake
// microphone (a tone): no real voice is ever recorded. Safari's half of the Done when is by hand.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const notes = (page: Page) => log(page).getByRole('slider', { name: 'Posición en la nota de voz' })
/** The messages holding a note (`has` is relative to each row: it must not start from the log). */
const noteRows = (page: Page) => log(page).getByRole('listitem').filter({ has: page.getByRole('slider', { name: 'Posición en la nota de voz' }) })

let microphone: Browser
test.beforeAll(async () => {
  microphone = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
})
test.afterAll(async () => microphone.close())

async function openChannel(browser: Browser, person: Person, channelId: string, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport, baseURL: 'http://localhost:5173' })
  await context.grantPermissions(['microphone'], { origin: 'http://localhost:5173' })
  const page = await context.newPage()
  const listening = joinedTopic(page, `realtime:channel:${channelId}`)
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await listening
  return page
}

/** Records about `seconds` with the fake microphone and sends it. */
async function record(page: Page, seconds: number) {
  await page.getByRole('button', { name: 'Grabar nota de voz' }).click()
  const timer = page.getByRole('timer')
  await expect(timer).toContainText('Grabando 0:00')
  await page.waitForTimeout(seconds * 1000 + 300)
  await expect(timer).toContainText(new RegExp(`0:0[${seconds}${seconds + 1}]`))
  await page.getByRole('button', { name: 'Enviar nota de voz' }).click()
  await expect(page.getByRole('button', { name: 'Grabar nota de voz' })).toBeVisible({ timeout: 10000 })
}

test('M7 (Chrome): a recorded note is MP4/AAC, shows its peaks and length before it is played, and plays', async ({ browser }) => {
  test.setTimeout(90_000)
  const [ana, beto] = await Promise.all([createActivePerson('va'), createActivePerson('vb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const anaPage = await openChannel(microphone, ana, id)
  const betoPage = await openChannel(browser, beto, id)
  const audioRequests: string[] = []
  betoPage.on('request', (request) => {
    if (request.url().includes('.m4a')) audioRequests.push(request.url())
  })

  // While recording: the time moves, and the level moves with the tone.
  await anaPage.getByRole('button', { name: 'Grabar nota de voz' }).click()
  await expect(anaPage.getByRole('timer')).toContainText(/Grabando 0:0[23]/, { timeout: 5000 })
  const levels = new Set<string>()
  for (let sample = 0; sample < 10; sample++) {
    levels.add(await anaPage.locator('[title="Nivel del micrófono"] span').evaluate((bar) => (bar as HTMLElement).style.transform))
    await anaPage.waitForTimeout(100)
  }
  expect(levels.size).toBeGreaterThan(1)
  await anaPage.waitForTimeout(5300)
  await anaPage.getByRole('button', { name: 'Enviar nota de voz' }).click()

  // In Beto's list: 48 bars and its length, before anything is downloaded.
  await expect(notes(betoPage)).toHaveCount(1, { timeout: 10000 })
  await expect(notes(betoPage).locator('span span')).toHaveCount(48)
  const row = noteRows(betoPage)
  await expect(row).toContainText(/0:0[789]/)
  expect(audioRequests).toEqual([])

  // Stored as MP4 with AAC, with its length and peaks.
  const [mime, duration, peaks] = (await sql(`select mime_type, duration_ms, jsonb_array_length(waveform) from public.attachments where channel_id = '${id}' and kind = 'voice'`)).split('|')
  expect(mime).toBe('audio/mp4')
  expect(Number(duration)).toBeGreaterThan(7000)
  expect(peaks).toBe('48')

  // Played: asked for now, the time moves; 1,5× and 2× set the speed; the arrow seeks 5 s.
  await row.getByRole('button', { name: 'Reproducir nota de voz' }).click()
  await expect(row.getByRole('button', { name: 'Pausar nota de voz' })).toBeVisible()
  await expect.poll(() => audioRequests.length).toBeGreaterThan(0)
  await expect.poll(() => row.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0.5)
  expect(await row.locator('audio').evaluate((audio: HTMLAudioElement) => audio.duration)).toBeGreaterThan(6)
  await row.getByRole('button', { name: 'Velocidad 1×' }).click()
  expect(await row.locator('audio').evaluate((audio: HTMLAudioElement) => audio.playbackRate)).toBe(1.5)
  await row.getByRole('button', { name: 'Velocidad 1,5×' }).click()
  expect(await row.locator('audio').evaluate((audio: HTMLAudioElement) => audio.playbackRate)).toBe(2)
  await row.getByRole('button', { name: 'Pausar nota de voz' }).click()
  await notes(betoPage).focus()
  await betoPage.keyboard.press('Home')
  await betoPage.keyboard.press('ArrowRight')
  await expect(notes(betoPage)).toHaveAttribute('aria-valuenow', '5')
  expect(Math.round(await row.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime))).toBe(5)
  // Played to the end, it is ready to play again.
  await row.getByRole('button', { name: 'Reproducir nota de voz' }).click()
  await expect(row.getByRole('button', { name: 'Reproducir nota de voz' })).toBeVisible({ timeout: 10000 })
})

test('starting one note pauses the other; Discard sends nothing', async () => {
  test.setTimeout(90_000)
  const [ana] = await Promise.all([createActivePerson('vc')])
  const { id } = await freshChannel(ana, 'public')
  const page = await openChannel(microphone, ana, id)
  await record(page, 3)
  await record(page, 3)
  await expect(notes(page)).toHaveCount(2, { timeout: 10000 })

  const [first, second] = await noteRows(page).all()
  await first!.getByRole('button', { name: 'Reproducir nota de voz' }).click()
  await expect(first!.getByRole('button', { name: 'Pausar nota de voz' })).toBeVisible()
  await second!.getByRole('button', { name: 'Reproducir nota de voz' }).click()
  await expect(second!.getByRole('button', { name: 'Pausar nota de voz' })).toBeVisible()
  await expect(first!.getByRole('button', { name: 'Reproducir nota de voz' })).toBeVisible()

  // Discard: nothing is sent.
  await page.getByRole('button', { name: 'Grabar nota de voz' }).click()
  await expect(page.getByRole('timer')).toContainText(/Grabando 0:0[12]/, { timeout: 5000 })
  await page.getByRole('button', { name: 'Descartar nota de voz' }).click()
  await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeVisible()
  await page.waitForTimeout(500)
  expect(await sql(`select count(*) from public.attachments where channel_id = '${id}' and kind = 'voice'`)).toBe('2')
})

test('a refused microphone says how to allow it, and asks again', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('vd')])
  const { id } = await freshChannel(ana, 'public')
  const context = await browser.newContext({ viewport: { width: 360, height: 760 } })
  // As the browser answers once the person said no.
  await context.addInitScript(() => {
    ;(window as unknown as { asked: number }).asked = 0
    navigator.mediaDevices.getUserMedia = async () => {
      ;(window as unknown as { asked: number }).asked += 1
      throw new DOMException('Permission denied', 'NotAllowedError')
    }
  })
  const page = await context.newPage()
  await signInWith(page, { ...ana, next: `/c/${id}` })
  await page.getByRole('button', { name: 'Grabar nota de voz' }).click()
  await expect(page.getByText('FMRoom no tiene permiso para usar el micrófono.')).toBeVisible()
  await expect(page.getByText(/^En Safari:/)).toBeVisible()
  // Asked again on the press (React asks twice on mount in development: count from where it is).
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked)
  const before = await asked()
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click()
  await expect.poll(asked).toBeGreaterThan(before)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('voice-refused-360.png') })
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('textbox', { name: 'Escribe un mensaje' })).toBeFocused()
})

test('recording stops by itself at 5:00, and the note can still be sent', async () => {
  test.setTimeout(90_000)
  const [ana] = await Promise.all([createActivePerson('ve')])
  const { id } = await freshChannel(ana, 'public')
  const context = await microphone.newContext({ viewport: { width: 1280, height: 800 }, baseURL: 'http://localhost:5173' })
  await context.grantPermissions(['microphone'], { origin: 'http://localhost:5173' })
  const page = await context.newPage()
  await page.clock.install()
  await signInWith(page, { ...ana, next: `/c/${id}` })
  await page.getByRole('button', { name: 'Grabar nota de voz' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.clock.fastForward('05:01')
  await expect(page.getByText('Llegaste a 5 minutos.')).toBeVisible({ timeout: 10000 })
  await page.getByRole('button', { name: 'Enviar nota de voz' }).click()
  await expect(notes(page)).toHaveCount(1, { timeout: 15000 })
  expect(await sql(`select duration_ms from public.attachments where channel_id = '${id}' and kind = 'voice'`)).toBe('300000')
  await context.close()
})

for (const width of [360, 1280]) {
  test(`the recording panel and a note fit at ${width} px in both themes`, async () => {
    test.setTimeout(90_000)
    const [ana] = await Promise.all([createActivePerson('vf')])
    const { id } = await freshChannel(ana, 'public')
    const page = await openChannel(microphone, ana, id, { width, height: 760 })
    await record(page, 2)
    await expect(notes(page)).toHaveCount(1, { timeout: 10000 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await expect(notes(page)).toHaveCount(1)
      await page.getByRole('button', { name: 'Grabar nota de voz' }).click()
      await expect(page.getByRole('timer')).toContainText(/0:0[12]/, { timeout: 5000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      const box = (await notes(page).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: test.info().outputPath(`voice-${width}-${theme}.png`) })
      await page.getByRole('button', { name: 'Descartar nota de voz' }).click()
    }
    await page.context().close()
  })
}
