import { type Browser, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signIn, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, PUBLISHABLE_KEY, sendMessages, tokenFor } from './local-stack.ts'

// 036: areas. A company admin keeps the list and gives each person theirs; everyone sees them
// beside a name. Fresh people and fresh area names, so nothing seeded changes.

async function openAsAdmin(browser: Browser) {
  const page = await (await browser.newContext()).newPage()
  await signIn(page, { who: 'ana', next: '/admin' })
  await expect(page.getByRole('heading', { level: 2, name: 'Áreas' })).toBeVisible()
  return page
}

async function openAs(browser: Browser, person: { email: string; password: string }, next: string) {
  const page = await (await browser.newContext()).newPage()
  await signInWith(page, { ...person, next })
  return page
}

async function areaMenu(admin: Page, area: string, action: string) {
  await admin.getByRole('button', { name: `Acciones de ${area}` }).click()
  await admin.getByRole('menuitem', { name: action }).click()
}

const freshArea = () => `Área ${Math.random().toString(36).slice(2, 8)}`

test('A7: an admin makes, renames and deletes an area and gives a person two; another browser sees them live', async ({ browser }) => {
  const writer = await createActivePerson('writer')
  const viewer = await createActivePerson('viewer')
  const channel = await freshChannel(writer, 'public', [viewer])
  await sendMessages(writer, channel.id, ['Hola desde producción'])

  const theirs = await openAs(browser, viewer, '/browse')
  const directoryJoined = joinedTopic(theirs, 'directory')
  await theirs.goto(`/c/${channel.id}`)
  await directoryJoined
  const row = theirs.getByRole('listitem').filter({ hasText: 'Hola desde producción' })
  await expect(row).toBeVisible()

  const admin = await openAsAdmin(browser)
  // Create, then rename.
  const first = freshArea()
  const renamed = `${first} y shows`
  await admin.getByRole('button', { name: 'Nueva área' }).click()
  await admin.getByRole('dialog', { name: 'Nueva área' }).getByLabel('Nombre del área').fill(first)
  await admin.getByRole('button', { name: 'Crear área' }).click()
  await expect(admin.getByRole('dialog', { name: 'Nueva área' })).toBeHidden()
  await expect(admin.getByRole('listitem').filter({ hasText: first })).toBeVisible()
  await areaMenu(admin, first, 'Cambiar nombre')
  const renameDialog = admin.getByRole('dialog', { name: `Cambiar el nombre de «${first}»` })
  await renameDialog.getByLabel('Nombre del área').fill(renamed)
  await renameDialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(renameDialog).toBeHidden()

  // A taken name, in other capitals, is refused under the field.
  await admin.getByRole('button', { name: 'Nueva área' }).click()
  const taken = admin.getByRole('dialog', { name: 'Nueva área' })
  await taken.getByLabel('Nombre del área').fill('MARKETING')
  await taken.getByRole('button', { name: 'Crear área' }).click()
  await expect(taken.getByText('Ya existe un área con ese nombre.')).toBeVisible()
  await taken.getByRole('button', { name: 'Cancelar' }).click()

  // Two areas for the writer.
  await admin.getByRole('button', { name: `Acciones para ${writer.displayName}` }).click()
  await admin.getByRole('menuitem', { name: 'Cambiar áreas' }).click()
  const choose = admin.getByRole('dialog', { name: `Áreas de ${writer.displayName}`, exact: true })
  await choose.getByRole('checkbox', { name: 'Marketing' }).click()
  await choose.getByRole('checkbox', { name: renamed }).click()
  const savedAt = Date.now()
  await choose.getByRole('button', { name: 'Guardar' }).click()
  await expect(choose).toBeHidden()

  // The other browser, with no reload: beside the name on the message, and on the card.
  await expect(row).toContainText(`${renamed} · Marketing`)
  console.log(`areas in the other browser after ${Date.now() - savedAt} ms`)
  await row.getByRole('button', { name: writer.displayName }).click()
  const card = theirs.getByRole('dialog', { name: writer.displayName })
  await expect(card.getByRole('list', { name: 'Áreas' }).getByRole('listitem')).toHaveText([renamed, 'Marketing'])
  await card.press('Escape')

  // Deleting the area takes it off everyone.
  await areaMenu(admin, renamed, 'Eliminar área')
  const confirm = admin.getByRole('dialog', { name: `¿Eliminar el área «${renamed}»?` })
  await expect(confirm.getByText('1 persona la tiene y dejará de tenerla.')).toBeVisible()
  await confirm.getByRole('button', { name: `Eliminar «${renamed}»` }).click()
  await expect(confirm).toBeHidden()
  await expect(row).toContainText('Marketing')
  await expect(row).not.toContainText(renamed)
})

test('A7: a member cannot create an area or change anyone’s areas, by a direct request either', async ({ page }) => {
  const asBeto = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${await tokenFor('beto@users.fmroom.invalid')}`, 'Content-Type': 'application/json' }
  const create = await fetch(`${API_URL}/rest/v1/areas`, { method: 'POST', headers: asBeto, body: JSON.stringify({ name: freshArea() }) })
  expect(create.status).toBe(403)
  const list = (await (await fetch(`${API_URL}/rest/v1/areas?select=id,name&name=eq.Marketing`, { headers: asBeto })).json()) as { id: string }[]
  expect(list).toHaveLength(1)
  const give = await fetch(`${API_URL}/rest/v1/profile_areas`, {
    method: 'POST',
    headers: asBeto,
    body: JSON.stringify({ profile_id: '22222222-2222-4222-8222-222222222222', area_id: list[0]!.id }),
  })
  expect(give.status).toBe(403)
  const rename = await fetch(`${API_URL}/rest/v1/areas?id=eq.${list[0]!.id}`, {
    method: 'PATCH',
    headers: { ...asBeto, Prefer: 'return=representation' },
    body: JSON.stringify({ name: 'Mercadeo' }),
  })
  expect(await rename.json()).toEqual([])

  // In the app, a member never reaches /admin, and Settings says only an admin changes areas.
  await signIn(page, { who: 'beto', next: '/settings' })
  await expect(page.getByRole('heading', { level: 3, name: 'Áreas' })).toBeVisible()
  await expect(page.getByText('Solo un administrador las cambia.')).toBeVisible()
  await expect(page.getByText('Sin áreas')).toBeVisible()
  await page.goto('/admin')
  await expect(page).not.toHaveURL(/\/admin/)
})

test('A7: a person created with areas has them at once', async ({ browser }) => {
  const admin = await openAsAdmin(browser)
  const username = `area${Math.random().toString(36).slice(2, 8)}`
  const name = `Prueba ${username}`
  await admin.getByLabel('Nombre de usuario').fill(username)
  await admin.getByLabel('Nombre', { exact: true }).fill(name)
  await admin.getByRole('group', { name: 'Áreas' }).getByRole('checkbox', { name: 'Diseño' }).click()
  await admin.getByRole('button', { name: 'Crear persona' }).click()
  await expect(admin.getByText(new RegExp(`@${username}`)).first()).toBeVisible()
  const personRow = admin.getByRole('listitem').filter({ hasText: `@${username}` })
  await expect(personRow).toContainText('Diseño')
})

for (const width of [360, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A7: the areas section and dialog fit at ${width} px, ${theme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: theme })
      const page = await context.newPage()
      await page.addInitScript((value) => localStorage.setItem('fmroom:theme', value), theme)
      await signIn(page, { who: 'ana', next: '/admin' })
      await expect(page.getByRole('heading', { level: 2, name: 'Áreas' })).toBeVisible()
      await page.getByRole('heading', { level: 2, name: 'Áreas' }).scrollIntoViewIfNeeded()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await page.getByRole('button', { name: 'Acciones para Beto' }).click()
      await page.getByRole('menuitem', { name: 'Cambiar áreas' }).click()
      const dialog = page.getByRole('dialog', { name: 'Áreas de Beto', exact: true })
      await expect(dialog.getByRole('checkbox', { name: 'Marketing' })).toBeVisible()
      const box = (await dialog.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await dialog.getByRole('button', { name: 'Cancelar' }).click()
    })
  }
}
