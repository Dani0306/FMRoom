import { type Browser, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

type Person = Awaited<ReturnType<typeof createActivePerson>>
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
/** The side panel, named after its channel (toasts are dialogs too). */
const panel = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })
const suffix = () => Math.random().toString(36).slice(2, 7)

/** A plain member's menu on another person's row: "Enviar mensaje" and nothing else (M3). */
async function onlyMessage(page: Page, channelName: string, personName: string) {
  await panel(page, channelName).getByRole('button', { name: `Acciones para ${personName}` }).click()
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Enviar mensaje'])
  await page.keyboard.press('Escape')
}

async function as(person: { email: string; password: string }) {
  const token = await tokenFor(person.email, person.password)
  return { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

/** A channel made through the API as the app makes it, with people added by its creator. */
async function channel(creator: Person, kind: 'public' | 'private', add: Person[] = []) {
  const headers = await as(creator)
  const id = crypto.randomUUID()
  const name = `${kind === 'public' ? 'Abierto' : 'Cerrado'} ${suffix()}`
  expect((await fetch(`${API_URL}/rest/v1/channels`, { method: 'POST', headers, body: JSON.stringify({ id, kind, name }) })).status).toBe(201)
  for (const person of add) {
    const added = await fetch(`${API_URL}/rest/v1/channel_members`, { method: 'POST', headers, body: JSON.stringify({ channel_id: id, user_id: person.id }) })
    expect(added.status).toBe(201)
  }
  return { id, name }
}

async function open(browser: Browser, person: Person, path: string, width = 1280) {
  const page = await (await browser.newContext()).newPage()
  await page.setViewportSize({ width, height: 800 })
  const listening = joinedTopic(page, `realtime:user:${person.id}`)
  await signInWith(page, { ...person, next: path })
  await listening
  return page
}

test('C5 public: a member adds someone (live in their sidebar); an admin changes roles and removes, closing their conversation', async ({ browser }) => {
  const [admin, member, newcomer] = await Promise.all([createActivePerson('adm'), createActivePerson('mem'), createActivePerson('new')])
  const { id, name } = await channel(admin, 'public', [member])

  const newcomerPage = await open(browser, newcomer, '/browse')
  const memberPage = await open(browser, member, `/c/${id}`)
  await memberPage.getByRole('button', { name: '2 miembros' }).click()
  await panel(memberPage, name).getByRole('button', { name: 'Agregar personas' }).click()
  await panel(memberPage, name).getByRole('searchbox', { name: 'Buscar personas' }).fill(newcomer.displayName)
  await panel(memberPage, name).getByRole('button', { name: `Agregar a ${newcomer.displayName}` }).click()
  await expect(sidebar(newcomerPage).getByRole('link', { name })).toBeVisible({ timeout: 3000 })
  await panel(memberPage, name).getByRole('button', { name: 'Listo' }).click()
  await expect(panel(memberPage, name).getByRole('listitem').filter({ hasText: newcomer.displayName })).toBeVisible()
  // A member manages nothing: another person's menu only offers a direct message (M3).
  await onlyMessage(memberPage, name, newcomer.displayName)

  // The newcomer opens it; the admin makes them admin and back, then removes them.
  await sidebar(newcomerPage).getByRole('link', { name }).click()
  await expect(newcomerPage.getByRole('heading', { level: 1, name })).toBeVisible()
  const adminPage = await open(browser, admin, `/c/${id}`)
  await adminPage.getByRole('button', { name: '3 miembros' }).click()
  const row = panel(adminPage, name).getByRole('listitem').filter({ hasText: newcomer.displayName })
  await panel(adminPage, name).getByRole('button', { name: `Acciones para ${newcomer.displayName}` }).click()
  await adminPage.getByRole('menuitem', { name: 'Hacer administrador' }).click()
  await expect(row).toContainText('Administrador')
  await panel(adminPage, name).getByRole('button', { name: `Acciones para ${newcomer.displayName}` }).click()
  await adminPage.getByRole('menuitem', { name: 'Hacer miembro' }).click()
  await expect(row).not.toContainText('Administrador')
  await panel(adminPage, name).getByRole('button', { name: `Acciones para ${newcomer.displayName}` }).click()
  await adminPage.getByRole('menuitem', { name: 'Quitar del canal' }).click()

  await expect(newcomerPage.getByText('Ya no estás en este canal.')).toBeVisible({ timeout: 3000 })
  await expect(sidebar(newcomerPage).getByRole('link', { name })).toHaveCount(0)
})

test('C5 private: a member has no Add control, only "Enviar mensaje" in a row menu and no settings; its admin adds people', async ({ browser }) => {
  const [admin, member, guest] = await Promise.all([createActivePerson('padm'), createActivePerson('pmem'), createActivePerson('pguest')])
  const { id, name } = await channel(admin, 'private', [member])

  const memberPage = await open(browser, member, `/c/${id}`)
  await expect(memberPage.getByRole('button', { name: 'Ajustes del canal' })).toHaveCount(0)
  await memberPage.getByRole('button', { name: '2 miembros' }).click()
  await expect(panel(memberPage, name).getByRole('listitem')).toHaveCount(2)
  await expect(panel(memberPage, name).getByRole('button', { name: 'Agregar personas' })).toHaveCount(0)
  await onlyMessage(memberPage, name, admin.displayName)

  const adminPage = await open(browser, admin, `/c/${id}`)
  await adminPage.getByRole('button', { name: '2 miembros' }).click()
  await panel(adminPage, name).getByRole('button', { name: 'Agregar personas' }).click()
  await panel(adminPage, name).getByRole('searchbox', { name: 'Buscar personas' }).fill(guest.displayName)
  await panel(adminPage, name).getByRole('button', { name: `Agregar a ${guest.displayName}` }).click()
  await panel(adminPage, name).getByRole('button', { name: 'Listo' }).click()
  await expect(panel(adminPage, name).getByRole('listitem').filter({ hasText: guest.displayName })).toBeVisible()
  // The member's open panel follows live.
  await expect(panel(memberPage, name).getByRole('listitem')).toHaveCount(3, { timeout: 3000 })
})

test('the last admin cannot leave; with a second admin they can, and the app moves on', async ({ browser }) => {
  const [admin, member] = await Promise.all([createActivePerson('ladm'), createActivePerson('lmem')])
  const { id, name } = await channel(admin, 'public', [member])
  const page = await open(browser, admin, `/c/${id}`)
  await page.getByRole('button', { name: '2 miembros' }).click()
  await expect(panel(page, name).getByRole('button', { name: 'Salir del canal' })).toBeDisabled()
  await expect(panel(page, name).getByText('Eres el único administrador. Nombra a otro antes de salir.')).toBeVisible()

  await panel(page, name).getByRole('button', { name: `Acciones para ${member.displayName}` }).click()
  await page.getByRole('menuitem', { name: 'Hacer administrador' }).click()
  await expect(panel(page, name).getByRole('button', { name: 'Salir del canal' })).toBeEnabled()
  await panel(page, name).getByRole('button', { name: 'Salir del canal' }).click()
  await expect(page).not.toHaveURL(new RegExp(`/c/${id}$`))
  await expect(sidebar(page).getByRole('link', { name })).toHaveCount(0)
})

test('settings: rename, topic, private and back reach the other browser live; a taken name is refused; archive', async ({ browser }) => {
  const [admin, member, outsider] = await Promise.all([createActivePerson('sadm'), createActivePerson('smem'), createActivePerson('sout')])
  const { id } = await channel(admin, 'public', [member])
  const memberPage = await open(browser, member, `/c/${id}`)
  const adminPage = await open(browser, admin, `/c/${id}`)

  await adminPage.getByRole('button', { name: 'Ajustes del canal' }).click()
  // Renaming renames the panel too: find it by its tabs, which toasts do not have.
  const form = adminPage.getByRole('dialog').filter({ has: adminPage.getByRole('tab', { name: 'Ajustes' }) })
  await form.getByLabel('Nombre').fill('general')
  await expect(form.getByText('Ese nombre ya existe.')).toBeVisible()
  const renamed = `Renombrado ${suffix()}`
  await form.getByLabel('Nombre').fill(renamed)
  await form.getByLabel('Tema (opcional)').fill('Nuevo tema')
  await form.getByRole('radio', { name: 'Privado' }).click()
  await form.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(form.getByText('Cambios guardados.')).toBeVisible()

  await expect(memberPage.getByRole('heading', { level: 1, name: renamed })).toBeVisible({ timeout: 3000 })
  await expect(memberPage.getByText('Nuevo tema')).toBeVisible()
  await expect(sidebar(memberPage).getByRole('link', { name: new RegExp(`^${renamed}\\b`) })).toBeVisible()
  await expect(memberPage.getByRole('banner').getByRole('img', { name: 'Privado' })).toBeVisible()

  await form.getByRole('radio', { name: 'Público' }).click()
  await form.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(memberPage.getByRole('banner').getByRole('img', { name: 'Privado' })).toHaveCount(0, { timeout: 3000 })

  await form.getByRole('button', { name: 'Archivar canal' }).click()
  const confirm = adminPage.getByRole('dialog', { name: `¿Archivar ${renamed}?` })
  await confirm.getByRole('button', { name: 'Archivar' }).click()
  await expect(adminPage.getByText('Este canal está archivado.')).toBeVisible()
  await expect(sidebar(adminPage).getByRole('link', { name: renamed })).toHaveCount(0)
  await expect(memberPage.getByText('Este canal está archivado.')).toBeVisible({ timeout: 3000 })

  const outsiderPage = await open(browser, outsider, '/browse')
  await outsiderPage.getByRole('searchbox', { name: 'Filtrar canales' }).fill(renamed)
  await expect(outsiderPage.getByText('Nada coincide.')).toBeVisible()
})

test('a company admin who is a plain member of a private channel can add people to it', async ({ browser }) => {
  const [owner, companyAdmin, guest] = await Promise.all([createActivePerson('cown'), createActivePerson('cadm'), createActivePerson('cguest')])
  const ana = await as({ email: 'ana@users.fmroom.invalid', password: 'fmroom-local' })
  const promote = (role: 'admin' | 'member') =>
    fetch(`${API_URL}/rest/v1/rpc/set_company_role`, { method: 'POST', headers: ana, body: JSON.stringify({ p_user_id: companyAdmin.id, p_role: role }) })
  expect((await promote('admin')).ok).toBe(true)
  try {
    const { id, name } = await channel(owner, 'private', [companyAdmin])
    const page = await open(browser, companyAdmin, `/c/${id}`)
    await expect(page.getByRole('button', { name: 'Ajustes del canal' })).toBeVisible()
    await page.getByRole('button', { name: '2 miembros' }).click()
    await panel(page, name).getByRole('button', { name: 'Agregar personas' }).click()
    await panel(page, name).getByRole('searchbox', { name: 'Buscar personas' }).fill(guest.displayName)
    await panel(page, name).getByRole('button', { name: `Agregar a ${guest.displayName}` }).click()
    await panel(page, name).getByRole('button', { name: 'Listo' }).click()
    await expect(panel(page, name).getByRole('listitem').filter({ hasText: guest.displayName })).toBeVisible()
  } finally {
    await promote('member')
  }
})

test('a name changed in a second browser shows in the open member panel without a reload', async ({ browser }) => {
  const [admin, member] = await Promise.all([createActivePerson('nadm'), createActivePerson('nmem')])
  const { id, name } = await channel(admin, 'public', [member])
  const page = await open(browser, admin, `/c/${id}`)
  await page.getByRole('button', { name: '2 miembros' }).click()
  await expect(panel(page, name).getByRole('listitem').filter({ hasText: member.displayName })).toBeVisible()
  const newName = `Nombre nuevo ${suffix()}`
  const changed = await fetch(`${API_URL}/rest/v1/profiles?id=eq.${member.id}`, {
    method: 'PATCH',
    headers: await as(member),
    body: JSON.stringify({ display_name: newName }),
  })
  expect(changed.ok).toBe(true)
  await expect(panel(page, name).getByRole('listitem').filter({ hasText: newName })).toBeVisible({ timeout: 3000 })
})

for (const width of [360, 1280]) {
  test(`the panel fits at ${width} px, in both themes`, async ({ browser }, testInfo) => {
    const [admin, member] = await Promise.all([createActivePerson('fadm'), createActivePerson('fmem')])
    const { id, name } = await channel(admin, 'public', [member])
    const page = await open(browser, admin, `/c/${id}`, width)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await page.getByRole('button', { name: '2 miembros' }).click()
      await expect(panel(page, name).getByRole('listitem')).toHaveCount(2)
      await page.waitForTimeout(400)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.screenshot({ path: testInfo.outputPath(`members-${width}-${theme}.png`) })
      await panel(page, name).getByRole('tab', { name: 'Ajustes' }).click()
      await page.waitForTimeout(300)
      await page.screenshot({ path: testInfo.outputPath(`settings-${width}-${theme}.png`) })
      await page.keyboard.press('Escape')
    }
  })
}
