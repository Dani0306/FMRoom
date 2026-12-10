import { type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages } from './local-stack.ts'

// M4: edit and delete, with fresh people and channels (the seeded ones keep their order).
type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const row = (page: Page, text: string) => log(page).getByRole('listitem').filter({ hasText: text })
const suffix = () => Math.random().toString(36).slice(2, 7)

async function openChannel(browser: Browser, person: Person, channelId: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })
  const page = await context.newPage()
  const listening = joinedTopic(page, `realtime:channel:${channelId}`)
  await signInWith(page, { ...person, next: `/c/${channelId}` })
  await listening
  return page
}

/** The "…" of a message (hover first, as a mouse would), then its menu's items. */
async function actionsOf(page: Page, text: string) {
  await row(page, text).hover()
  await row(page, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  return menu
}

test('M4: an edit and a delete reach the other browser within a second; a member has no Edit on another\'s message', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ea'), createActivePerson('eb')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const [mine, gone, hers] = [`Mío ${suffix()}`, `Borrar ${suffix()}`, `De Ana ${suffix()}`]
  await sendMessages(beto, id, [mine, gone])
  await sendMessages(ana, id, [hers])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)

  // Beto edits his own: the composer takes it, Enter saves.
  await (await actionsOf(betoPage, mine)).getByRole('menuitem', { name: 'Editar' }).click()
  await expect(betoPage.getByText('Editando mensaje')).toBeVisible()
  await expect(composer(betoPage)).toHaveValue(mine)
  await expect(composer(betoPage)).toBeFocused()
  const edited = `${mine} editado`
  await composer(betoPage).fill(edited)
  const editedAt = Date.now()
  await composer(betoPage).press('Enter')
  await expect(row(betoPage, edited)).toContainText('(editado)')
  await expect(row(anaPage, edited)).toContainText('(editado)', { timeout: 1000 })
  console.log(`M4: the edit in the other browser after ${Date.now() - editedAt} ms`)
  await expect(composer(betoPage)).toHaveValue('')
  await expect(betoPage.getByText('Editando mensaje')).toHaveCount(0)

  // Beto deletes another of his: asked once, then gone for both.
  await (await actionsOf(betoPage, gone)).getByRole('menuitem', { name: 'Eliminar' }).click()
  const dialog = betoPage.getByRole('dialog', { name: '¿Eliminar este mensaje?' })
  await expect(dialog).toContainText('Se borrará para todos y no se puede deshacer.')
  const deletedAt = Date.now()
  await dialog.getByRole('button', { name: 'Eliminar' }).click()
  await expect(log(betoPage).getByText(gone)).toHaveCount(0)
  await expect(log(anaPage).getByText(gone)).toHaveCount(0, { timeout: 1000 })
  console.log(`M4: the delete in the other browser after ${Date.now() - deletedAt} ms`)
  await expect(log(anaPage).getByText('Mensaje eliminado')).toBeVisible()
  await expect(betoPage.getByRole('heading', { level: 1 })).toBeFocused()

  // On Ana's message Beto, a member, may only copy it.
  const menu = await actionsOf(betoPage, hers)
  await expect(menu.getByRole('menuitem')).toHaveText(['Responder', 'Crear tarea', 'Copiar texto'])
  await betoPage.keyboard.press('Escape')
  await expect(row(betoPage, hers).getByRole('button', { name: 'Acciones del mensaje' })).toBeFocused()

  // Ana, the channel's admin, deletes Beto's message but cannot edit it.
  const adminMenu = await actionsOf(anaPage, edited)
  await expect(adminMenu.getByRole('menuitem')).toHaveText(['Responder', 'Crear tarea', 'Copiar texto', 'Eliminar'])
  await adminMenu.getByRole('menuitem', { name: 'Eliminar' }).click()
  await anaPage.getByRole('dialog', { name: '¿Eliminar este mensaje?' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect(log(betoPage).getByText(edited)).toHaveCount(0, { timeout: 1000 })

  // And the database agrees: Beto's own request to edit Ana's message changes nothing.
  const messages = (await (await fetch(`${API_URL}/rest/v1/messages?select=id,body&channel_id=eq.${id}`, { headers: await headersFor(beto) })).json()) as { id: string; body: string }[]
  const hersId = messages.find((message) => message.body === hers)!.id
  const attempt = await fetch(`${API_URL}/rest/v1/messages?id=eq.${hersId}`, {
    method: 'PATCH',
    headers: { ...(await headersFor(beto)), Prefer: 'return=representation' },
    body: JSON.stringify({ body: 'cambiado por Beto' }),
  })
  expect(attempt.ok ? await attempt.json() : []).toEqual([])
})

test('Escape gives up an edit and brings the draft back; an unchanged save sends nothing; a refused one keeps the text', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('ec')])
  const { id } = await freshChannel(ana, 'public')
  const text = `Uno ${suffix()}`
  await sendMessages(ana, id, [text])
  const page = await openChannel(browser, ana, id)
  const patches: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && request.url().includes('/rest/v1/messages')) patches.push(request.url())
  })

  await composer(page).fill('a medias')
  await (await actionsOf(page, text)).getByRole('menuitem', { name: 'Editar' }).click()
  await expect(composer(page)).toHaveValue(text)
  await page.keyboard.press('Escape')
  await expect(composer(page)).toHaveValue('a medias')

  await (await actionsOf(page, text)).getByRole('menuitem', { name: 'Editar' }).click()
  await composer(page).press('Enter')
  await expect(composer(page)).toHaveValue('a medias')
  expect(patches).toEqual([])

  // Refused by the server: the message goes back, the toast says so, the edit is still there.
  await page.route('**/rest/v1/messages?**', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'permission denied' }) })
      : route.fallback(),
  )
  await (await actionsOf(page, text)).getByRole('menuitem', { name: 'Editar' }).click()
  await composer(page).fill(`${text} cambiado`)
  await composer(page).press('Enter')
  await expect(page.getByText('No se pudo guardar el cambio.')).toBeVisible()
  await expect(row(page, text)).not.toContainText('(editado)')
  await expect(composer(page)).toHaveValue(`${text} cambiado`)
  await expect(page.getByText('Editando mensaje')).toBeVisible()
})

test('on a phone a long press opens the same actions, and Editar works there', async ({ browser }) => {
  const [ana] = await Promise.all([createActivePerson('ed')])
  const { id } = await freshChannel(ana, 'public')
  const text = `Desde el teléfono ${suffix()}`
  await sendMessages(ana, id, [text])
  const page = await openChannel(browser, ana, id, { viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true })
  // No "…" on a touch screen.
  await expect(row(page, text).getByRole('button', { name: 'Acciones del mensaje' })).toBeHidden()

  const box = (await row(page, text).getByText(text).boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const point = { x: box.x + 20, y: box.y + box.height / 2 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  // Held past the 500 ms (well past: under the full suite's load the page can handle the touch
  // late); the actions open when the finger lifts, and stay open.
  await page.waitForTimeout(1200)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem')).toHaveText(['Responder', 'Crear tarea', 'Copiar texto', 'Editar', 'Eliminar'])
  await page.screenshot({ path: test.info().outputPath('long-press-360.png') })
  await menu.getByRole('menuitem', { name: 'Editar' }).tap()
  await composer(page).fill(`${text} bien`)
  await page.getByRole('button', { name: 'Guardar' }).tap()
  await expect(row(page, `${text} bien`)).toContainText('(editado)')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})

test("a deleted last message leaves the other person's sidebar preview; an archived channel offers only Copiar texto", async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ee'), createActivePerson('ef')])
  const { id } = await freshChannel(ana, 'public', [beto])
  const [before, last] = [`Antes ${suffix()}`, `Último ${suffix()}`]
  await sendMessages(beto, id, [before, last])
  const anaPage = await openChannel(browser, ana, id)
  const betoPage = await openChannel(browser, beto, id)
  const preview = async () =>
    ((await cachedQuery(anaPage, ['channels', 'mine'])) as { id: string; last_message_preview: string | null }[] | undefined)?.find((c) => c.id === id)
      ?.last_message_preview
  await expect.poll(preview).toBe(last)

  await (await actionsOf(betoPage, last)).getByRole('menuitem', { name: 'Eliminar' }).click()
  await betoPage.getByRole('dialog', { name: '¿Eliminar este mensaje?' }).getByRole('button', { name: 'Eliminar' }).click()
  await expect.poll(preview, { timeout: 5000 }).toBe(before)

  // Archived: read-only, so only Copiar texto, even on my own message as its admin.
  const archived = await fetch(`${API_URL}/rest/v1/channels?id=eq.${id}`, { method: 'PATCH', headers: await headersFor(ana), body: JSON.stringify({ archived_at: new Date().toISOString() }) })
  expect(archived.ok).toBe(true)
  await expect(anaPage.getByText('Este canal está archivado.')).toBeVisible({ timeout: 3000 })
  await expect((await actionsOf(anaPage, before)).getByRole('menuitem')).toHaveText(['Copiar texto'])
  await anaPage.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await anaPage.getByRole('menuitem', { name: 'Copiar texto' }).click()
  await expect(anaPage.getByText('Copiado')).toBeVisible()
  expect(await anaPage.evaluate(() => navigator.clipboard.readText())).toBe(before)
})
