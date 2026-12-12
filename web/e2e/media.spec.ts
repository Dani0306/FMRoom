import { type Browser, type Page } from '@playwright/test'
import { withoutLocation } from '../src/lib/exif.ts'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendVoiceNote, sql } from './local-stack.ts'

// 037 (M8): originals byte for byte, and videos that play in the conversation. Every picture and
// video here is drawn or recorded on the spot; none is real.

async function openAs(browser: Browser, person: { email: string; password: string }, next: string, viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  await signInWith(page, { ...person, next })
  return page
}

/** A JPEG drawn by the browser, with an EXIF block carrying an invented location. */
async function jpegWithLocation(page: Page): Promise<Buffer> {
  const drawn = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 480
      const context = canvas.getContext('2d')!
      context.fillStyle = '#2f6b4f'
      context.fillRect(0, 0, 640, 480)
      context.fillStyle = '#f2e7c9'
      context.fillRect(120, 90, 260, 200)
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/jpeg', 0.92))
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    }),
  )
  // An APP1 "Exif" block: a TIFF header, IFD0 pointing at a GPS directory with a latitude.
  const tiff = Buffer.alloc(100)
  tiff.write('II', 0, 'latin1')
  tiff.writeUInt16LE(42, 2)
  tiff.writeUInt32LE(8, 4)
  tiff.writeUInt16LE(1, 8)
  tiff.writeUInt16LE(0x8825, 10); tiff.writeUInt16LE(4, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(26, 18)
  tiff.writeUInt16LE(1, 26)
  tiff.writeUInt16LE(2, 28); tiff.writeUInt16LE(5, 30); tiff.writeUInt32LE(3, 32); tiff.writeUInt32LE(60, 36)
  for (let i = 0; i < 24; i++) tiff[60 + i] = 0x31 + (i % 9)
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const length = Buffer.alloc(2)
  length.writeUInt16BE(body.length + 2)
  return Buffer.concat([drawn.subarray(0, 2), Buffer.from([0xff, 0xe1]), length, body, drawn.subarray(2)])
}

/** A two-second WebM recorded from a canvas in the page: it says nothing of its length. */
async function recordedClip(page: Page): Promise<Buffer> {
  return Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 240
      const context = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => chunks.push(event.data)
      let frame = 0
      const draw = setInterval(() => {
        context.fillStyle = `hsl(${(frame * 12) % 360} 70% 45%)`
        context.fillRect(0, 0, 320, 240)
        frame++
      }, 33)
      recorder.start()
      await new Promise((resolve) => setTimeout(resolve, 2000))
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.stop()
      await stopped
      clearInterval(draw)
      return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
    }),
  )
}

async function storedBytes(person: { email: string; password: string }, path: string): Promise<Buffer> {
  const response = await fetch(`${API_URL}/storage/v1/object/attachments/${path}`, { headers: await headersFor(person) })
  expect(response.status).toBe(200)
  return Buffer.from(await response.arrayBuffer())
}

const picker = (page: Page, mode: 'media' | 'original') => page.locator('input[type=file]').nth(mode === 'media' ? 0 : 1)

test('M8: an original JPEG is stored byte for byte but for its location, shown inline and downloaded as sent', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('oa'), createActivePerson('ob')])
  const channel = await freshChannel(ana, 'public', [beto])
  const theirs = await openAs(browser, beto, '/browse')
  const joined = joinedTopic(theirs, `channel:${channel.id}`)
  await theirs.goto(`/c/${channel.id}`)
  await joined

  const mine = await openAs(browser, ana, `/c/${channel.id}`)
  const original = await jpegWithLocation(mine)
  await picker(mine, 'original').setInputFiles({ name: 'foto-original.jpg', mimeType: 'image/jpeg', buffer: original })
  await mine.getByRole('textbox', { name: 'Escribe un mensaje' }).fill('Original')
  await mine.getByRole('button', { name: 'Enviar' }).click()

  const row = theirs.getByRole('listitem').filter({ hasText: 'Original' })
  const box = row.getByRole('button', { name: 'Ver imagen foto-original.jpg' })
  await expect(box.locator('img')).toBeVisible({ timeout: 15_000 })

  // What was stored: the picked bytes with the GPS block zeroed, and nothing else changed.
  const path = (await sql(`select storage_path from public.attachments a join public.messages m on m.id = a.message_id where m.channel_id = '${channel.id}'`)).trim()
  const stored = await storedBytes(beto, path)
  expect(stored.length).toBe(original.length)
  expect(stored.equals(original)).toBe(false)
  expect(stored.equals(Buffer.from(withoutLocation(new Uint8Array(original))!))).toBe(true)
  expect(stored.includes(Buffer.from([0x31, 0x32, 0x33, 0x34, 0x35, 0x36]))).toBe(false)

  // Opened full size, and "Descargar" gives the file under its own name.
  await box.click()
  const viewer = theirs.getByRole('dialog', { name: 'foto-original.jpg' })
  await expect(viewer.getByRole('img', { name: 'foto-original.jpg' })).toBeVisible()
  const download = theirs.waitForEvent('download')
  await viewer.getByRole('button', { name: 'Descargar' }).click()
  expect((await download).suggestedFilename()).toBe('foto-original.jpg')
})

test('M8: a video plays in the other browser in place, its poster and length shown before any of it downloads, with no shift', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('va'), createActivePerson('vb')])
  const channel = await freshChannel(ana, 'public', [beto])
  const theirs = await openAs(browser, beto, '/browse')
  const joined = joinedTopic(theirs, `channel:${channel.id}`)
  await theirs.goto(`/c/${channel.id}`)
  await joined
  const videoRequests: string[] = []
  theirs.on('request', (request) => {
    if (/\.webm(\?|$)/.test(new URL(request.url()).pathname) || request.url().includes('.webm?')) videoRequests.push(request.url())
  })

  const mine = await openAs(browser, ana, `/c/${channel.id}`)
  const clip = await recordedClip(mine)
  await picker(mine, 'media').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: clip })
  await mine.getByRole('textbox', { name: 'Escribe un mensaje' }).fill('Un clip')
  await mine.getByRole('button', { name: 'Enviar' }).click()

  const row = theirs.getByRole('listitem').filter({ hasText: 'Un clip' })
  const play = row.getByRole('button', { name: 'Reproducir clip.webm' })
  await expect(play).toBeVisible({ timeout: 20_000 })
  const frame = play.locator('xpath=..')
  const before = await frame.boundingBox()
  await expect(frame.locator('img')).toBeVisible()
  await expect(frame).toContainText(/0:0[12]/)
  expect(await frame.boundingBox()).toEqual(before)
  expect(before!.width).toBe(320)
  expect(before!.height).toBe(240)

  // Stored as a video, with its size, length and poster.
  const stored = (await sql(`select a.kind || ' ' || width || 'x' || height || ' ' || (duration_ms between 1500 and 2600) || ' ' || (thumb_path is not null) from public.attachments a join public.messages m on m.id = a.message_id where m.channel_id = '${channel.id}'`)).trim()
  expect(stored).toBe('video 320x240 true true')
  expect(videoRequests).toEqual([])

  await play.click()
  const video = row.locator('video')
  await expect(video).toHaveAttribute('controls', '')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0)
  expect(videoRequests.length).toBeGreaterThan(0)
  // The play button is gone; the same box now holds the player.
  expect(await video.locator('xpath=..').boundingBox()).toEqual(before)

  // One at a time: a voice note started now pauses the video.
  await sendVoiceNote(ana, channel.id)
  const note = theirs.getByRole('button', { name: 'Reproducir nota de voz' }).last()
  await expect(note).toBeVisible()
  await note.click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
})

test('M8: a 30 MB video is refused before any upload', async ({ browser }) => {
  const ana = await createActivePerson('vc')
  const channel = await freshChannel(ana, 'public')
  const mine = await openAs(browser, ana, `/c/${channel.id}`)
  const uploads: string[] = []
  mine.on('request', (request) => {
    if (request.url().includes('/storage/v1/')) uploads.push(request.url())
  })
  await picker(mine, 'media').setInputFiles({ name: 'largo.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(30 * 1024 * 1024) })
  await expect(mine.getByText(/largo\.mp4/).filter({ hasText: /25 MB/ }).first()).toBeVisible()
  expect(uploads).toEqual([])
})

for (const width of [360, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`M8: the paperclip's menu fits and names both ways, at ${width} px, ${theme}`, async ({ browser }) => {
      const ana = await createActivePerson('vm')
      const channel = await freshChannel(ana, 'public')
      const context = await browser.newContext({ viewport: { width, height: 760 } })
      const page = await context.newPage()
      await page.addInitScript((value) => localStorage.setItem('fmroom:theme', value), theme)
      await signInWith(page, { ...ana, next: `/c/${channel.id}` })
      await page.getByRole('button', { name: 'Adjuntar archivos' }).click()
      const menu = page.getByRole('menu')
      await expect(menu.getByRole('menuitem', { name: /Foto o video/ })).toBeVisible()
      await expect(menu.getByRole('menuitem', { name: /Archivo · calidad original/ })).toContainText('HEIC')
      const box = (await menu.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Adjuntar archivos' })).toBeFocused()
    })
  }
}
