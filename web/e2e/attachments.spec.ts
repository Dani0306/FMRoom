import type { Browser, BrowserContextOptions, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { clientFor, createActivePerson, freshChannel, headersFor, API_URL, pngBuffer, sendPicture, sql, uploadAs } from './local-stack.ts'

// M6: pictures and files, with fresh people and channels. Every picture and PDF is made here.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const row = (page: Page, text: string) => log(page).getByRole('listitem').filter({ hasText: text })
const suffix = () => Math.random().toString(36).slice(2, 7)
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const objectsIn = (folder: string) => sql(`select count(*) from storage.objects where bucket_id = 'attachments' and name like '${folder}%'`)

async function openChannel(browser: Browser, person: Person, channelId: string, options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })).newPage()
  const listening = joinedTopic(page, `realtime:channel:${channelId}`)
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await listening
  return page
}

/** Layout shift on a page from now on (the Layout Instability API, as budget 7). */
async function watchShifts(page: Page) {
  await page.evaluate(() => {
    const record = window as unknown as { shifted: number }
    record.shifted = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!entry.hadRecentInput) record.shifted += entry.value
    }).observe({ type: 'layout-shift' })
  })
  return () => page.evaluate(() => (window as unknown as { shifted: number }).shifted)
}

/** The composer's pickers (037): "Foto o video" first, "Archivo · calidad original" second. */
async function attach(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[], mode: 'media' | 'original' = 'media') {
  await page.locator('input[type=file]').nth(mode === 'media' ? 0 : 1).setInputFiles(files)
}

test('M6: a picture and a PDF in one message reach the other browser, with no shift; a 30 MB file is refused; a non-member gets no address; a delete removes the files', async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('fa'), createActivePerson('fb'), createActivePerson('fc')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)
  const shifted = await watchShifts(betoPage)

  // Too big: refused by name, before any request.
  const uploads: string[] = []
  anaPage.on('request', (request) => {
    if (request.url().includes('/storage/v1/')) uploads.push(request.url())
  })
  await attach(anaPage, [{ name: 'enorme.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(30 * 1024 * 1024) }])
  await expect(anaPage.getByText('enorme.mov pesa más de 25 MB.')).toBeVisible()
  expect(uploads).toEqual([])

  await attach(anaPage, [
    { name: 'portada.png', mimeType: 'image/png', buffer: await pngBuffer(1600, 1000) },
    { name: 'contrato.pdf', mimeType: 'application/pdf', buffer: PDF },
  ])
  const tray = anaPage.getByRole('list', { name: 'Archivos adjuntos' })
  await expect(tray.getByRole('listitem')).toHaveCount(2)
  await expect(tray.getByRole('progressbar')).toHaveCount(0, { timeout: 15000 })
  const text = `Dos archivos ${suffix()}`
  await composer(anaPage).fill(text)
  await composer(anaPage).press('Enter')
  await expect(tray).toHaveCount(0)

  for (const page of [anaPage, betoPage]) {
    await expect(row(page, text).getByRole('button', { name: 'Descargar contrato.pdf' })).toContainText('PDF')
    const picture = row(page, text).getByRole('button', { name: /^Ver imagen portada/ })
    await expect(picture.locator('img')).toHaveJSProperty('complete', true, { timeout: 10000 })
    expect(await picture.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  }
  // Its box was there before the picture: nothing in Beto's list moved when it loaded.
  expect(await shifted()).toBe(0)

  // Caro, not a member, is refused an address for it, even knowing the path.
  const [file] = (await (await fetch(`${API_URL}/rest/v1/attachments?select=storage_path,message_id&channel_id=eq.${id}&kind=eq.file`, { headers: await headersFor(beto) })).json()) as { storage_path: string; message_id: string }[]
  const { client } = await clientFor(caro.email, caro.password)
  const refused = await client.storage.from('attachments').createSignedUrl(file!.storage_path, 60)
  expect(refused.data).toBeNull()
  expect(refused.error).not.toBeNull()

  // Ana deletes the message: its files leave storage, through the cleanup function.
  const folder = `${id}/${file!.message_id}/`
  expect(await objectsIn(folder)).toBe('3')
  await row(anaPage, text).hover()
  await row(anaPage, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
  await anaPage.getByRole('menuitem', { name: 'Eliminar' }).click()
  await anaPage.getByRole('dialog', { name: '¿Eliminar este mensaje?' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(row(betoPage, 'Mensaje eliminado')).toBeVisible()
  await expect.poll(() => objectsIn(folder), { timeout: 10000 }).toBe('0')
})

test('each upload shows its progress and can be cancelled; Send while uploading sends when done', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('fd')])
  const { id } = await freshChannel(ana, 'public')
  const page = await openChannel(browser, ana, id)

  // Held: progress shows; ✕ takes it away and nothing of it stays.
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/storage/v1/object/attachments/**', async (route) => {
    await held
    await route.continue()
  })
  await attach(page, [{ name: 'lento.pdf', mimeType: 'application/pdf', buffer: PDF }])
  await expect(page.getByRole('progressbar', { name: 'Subiendo lento.pdf' })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar lento.pdf' }).click()
  await expect(page.getByRole('list', { name: 'Archivos adjuntos' })).toHaveCount(0)

  // Send pressed while one is still uploading: it waits, then goes by itself.
  await attach(page, [{ name: 'informe.pdf', mimeType: 'application/pdf', buffer: PDF }])
  const text = `Cuando suba ${suffix()}`
  await composer(page).fill(text)
  await composer(page).press('Enter')
  await expect(page.getByText('Se enviará cuando terminen las subidas.')).toBeVisible()
  release()
  await expect(row(page, text).getByRole('button', { name: 'Descargar informe.pdf' })).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('Se enviará cuando terminen las subidas.')).toHaveCount(0)
})

test('a large file uploads resumably in 6 MB chunks, and goes on after a dropped chunk', async ({ browser }) => {
  test.setTimeout(90_000)
  const [ana] = await Promise.all([createActivePerson('fe')])
  const { id } = await freshChannel(ana, 'public')
  const page = await openChannel(browser, ana, id)
  const requests: string[] = []
  let dropped = false
  await page.route('**/storage/v1/upload/resumable**', async (route) => {
    const method = route.request().method()
    requests.push(method)
    if (method === 'PATCH' && !dropped && requests.filter((m) => m === 'PATCH').length === 2) {
      dropped = true
      return route.abort('connectionreset')
    }
    await route.continue()
  })
  await attach(page, [{ name: 'master.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(13 * 1024 * 1024, 7) }])
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 60000 })
  await composer(page).fill('El master')
  await composer(page).press('Enter')
  await expect(row(page, 'El master').getByRole('button', { name: 'Descargar master.wav' })).toContainText('14 MB')
  expect(requests).toEqual(['POST', 'PATCH', 'PATCH', 'HEAD', 'PATCH', 'PATCH'])
  // Sent, it is the message's: still stored, never ended by the upload's clean-up.
  expect(await sql(`select count(*) from storage.objects where bucket_id = 'attachments' and name like '${id}/%' and name like '%.wav'`)).toBe('1')
})

test('a dropped file and a pasted picture attach; a picture opens full size; a file downloads under its name', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('ff')])
  const { id } = await freshChannel(ana, 'public')
  const page = await openChannel(browser, ana, id)

  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['%PDF-1.4'], 'soltado.pdf', { type: 'application/pdf' }))
    const target = document.querySelector('[role=log]')!
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await expect(page.getByRole('list', { name: 'Archivos adjuntos' })).toContainText('soltado.pdf')
  const png = (await pngBuffer(800, 600)).toString('base64')
  await composer(page).focus()
  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], 'captura.png', { type: 'image/png' }))
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  }, png)
  await expect(page.getByRole('list', { name: 'Archivos adjuntos' })).toContainText('captura.png')
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 15000 })
  await composer(page).fill('Soltado y pegado')
  await composer(page).press('Enter')

  // Full size, in the viewer.
  await row(page, 'Soltado y pegado').getByRole('button', { name: /^Ver imagen captura/ }).click()
  const viewer = page.getByRole('dialog', { name: /^captura/ })
  await expect(viewer.locator('img')).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/attachments\//)
  await page.keyboard.press('Escape')
  await expect(row(page, 'Soltado y pegado').getByRole('button', { name: /^Ver imagen captura/ })).toBeFocused()

  // A download keeps the file's own name.
  const download = page.waitForEvent('download')
  await row(page, 'Soltado y pegado').getByRole('button', { name: 'Descargar soltado.pdf' }).click()
  expect((await download).suggestedFilename()).toBe('soltado.pdf')
})

test('the daily sweep removes an upload never sent, once it is over 24 hours old', async () => {
  const [ana] = await Promise.all([createActivePerson('fg')])
  const { id } = await freshChannel(ana, 'public')
  const folder = `${id}/${crypto.randomUUID()}/`
  await uploadAs(ana, `${folder}${crypto.randomUUID()}.pdf`, PDF, 'application/pdf')
  await uploadAs(ana, `${folder}${crypto.randomUUID()}.pdf`, PDF, 'application/pdf')
  // One made old; the other stays recent (it may still be sent).
  await sql(`update storage.objects set created_at = now() - interval '25 hours' where name = (select name from storage.objects where name like '${folder}%' order by name limit 1)`)
  // What the daily job runs.
  await sql(`select private.request_cleanup('sweep', null)`)
  await expect.poll(() => objectsIn(folder), { timeout: 15000 }).toBe('1')
})

test('opening a channel with pictures is its page plus one request for their addresses (budget 8)', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('fh')])
  const { id, name } = await freshChannel(ana, 'public')
  await sendPicture(ana, id, 'Primera')
  await sendPicture(ana, id, 'Segunda', { width: 600, height: 900 })
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  await signInWith(page, { ...ana, next: '/browse' })
  const requests: string[] = []
  // The page, and the signing of addresses (a POST); the pictures' own downloads are not requests to the API.
  page.on('request', (request) => {
    const url = request.url()
    if (url.includes('/rest/v1/rpc/channel_messages') || (request.method() === 'POST' && url.includes('/storage/v1/object/sign/'))) requests.push(new URL(url).pathname)
  })
  // The channel by its name, in Canales (the person's own name, also "Prueba …", opens Ajustes).
  await page.getByRole('region', { name: 'Canales', exact: true }).getByRole('link', { name }).click()
  await expect(row(page, 'Segunda').locator('img')).toHaveJSProperty('complete', true)
  expect(requests.filter((path) => path.includes('channel_messages'))).toHaveLength(1)
  expect(requests.filter((path) => path.includes('/object/sign/'))).toHaveLength(1)
})

for (const width of [360, 1280]) {
  test(`the tray, pictures and a file card fit at ${width} px in both themes`, async ({ browser }) => {
    const [ana] = await Promise.all([createActivePerson('fi')])
    const { id } = await freshChannel(ana, 'public')
    await sendPicture(ana, id, 'Una sola', { width: 3000, height: 1000 })
    const page = await openChannel(browser, ana, id, { viewport: { width, height: 760 } })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await expect(row(page, 'Una sola').locator('img')).toHaveJSProperty('complete', true)
      await attach(page, [
        { name: `un nombre de archivo bastante largo para ver cómo se corta ${theme}.pdf`, mimeType: 'application/pdf', buffer: PDF },
        { name: 'foto.png', mimeType: 'image/png', buffer: await pngBuffer(400, 300) },
      ])
      await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 15000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      const box = (await row(page, 'Una sola').getByRole('button', { name: /^Ver imagen/ }).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.waitForTimeout(300)
      await page.screenshot({ path: test.info().outputPath(`files-${width}-${theme}.png`) })
      while ((await page.getByRole('button', { name: /^Quitar / }).count()) > 0) await page.getByRole('button', { name: /^Quitar / }).first().click()
    }
  })
}
