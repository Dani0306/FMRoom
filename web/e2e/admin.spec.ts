import { type Browser, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, signIn, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, emailsTo, freshEmail, invitationTo, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

// Roles change who can do what across the whole file: one test at a time.
test.describe.configure({ mode: 'serial' })

async function openAsAdmin(browser: Browser) {
  const page = await (await browser.newContext()).newPage()
  await signIn(page, { who: 'ana', next: '/admin' })
  await expect(page.getByRole('heading', { level: 2, name: 'Personas' })).toBeVisible()
  return page
}

async function openAs(browser: Browser, person: { email: string; password: string }, next: string) {
  const page = await (await browser.newContext()).newPage()
  await signInWith(page, { ...person, next })
  return page
}

async function choose(admin: Page, name: string, action: string) {
  await admin.getByRole('button', { name: `Acciones para ${name}` }).click()
  await admin.getByRole('menuitem', { name: action }).click()
}

test('A6: removing a person sends their open tab to sign-in within 2 s, and their token opens nothing', async ({ browser }) => {
  const person = await createActivePerson('removed')
  const theirs = await openAs(browser, person, '/browse')
  await expect(theirs.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()
  // Their app has joined its user topic once the shell knows they are active.
  await expect.poll(async () => ((await cachedQuery(theirs, ['members', 'me'])) as { status?: string } | undefined)?.status).toBe('active')
  const saved = await theirs.evaluate(() => JSON.parse(localStorage.getItem('fmroom-auth') ?? 'null') as { access_token: string; refresh_token: string })

  const admin = await openAsAdmin(browser)
  await choose(admin, person.displayName, 'Eliminar de FMRoom')
  const dialog = admin.getByRole('dialog')
  await expect(dialog.getByText(`¿Eliminar a ${person.displayName} de FMRoom?`)).toBeVisible()
  await dialog.getByRole('button', { name: `Eliminar a ${person.displayName}` }).click()
  const removedAt = Date.now()

  // Their tab, on the sign-in page with the message, within 2 seconds.
  await expect(theirs).toHaveURL(/\/login\?reason=removed$/, { timeout: 2000 })
  await expect(theirs.getByRole('alert')).toHaveText('Tu acceso a FMRoom fue retirado.')
  expect(Date.now() - removedAt).toBeLessThan(2000)
  // Their device keeps nothing of FMRoom's data.
  await expect.poll(() => cachedQuery(theirs, ['members', 'me'])).toBeUndefined()

  // The admin's list says so, and the focus stayed on the page.
  await expect(admin.getByText(`${person.displayName} ya no tiene acceso a FMRoom.`)).toBeVisible()
  await expect(admin.getByRole('listitem').filter({ hasText: person.displayName })).toContainText('Eliminado')
  await expect(admin.getByRole('heading', { level: 2, name: 'Personas' })).toBeFocused()

  // The token they saved reads no rows; their refresh token is refused.
  const rows = await fetch(`${API_URL}/rest/v1/profiles?select=id`, {
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${saved.access_token}` },
  })
  expect(rows.status).toBe(200)
  expect(await rows.json()).toEqual([])
  const renewed = await fetch(`${API_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: saved.refresh_token }),
  })
  expect(renewed.ok).toBe(false)

  // They cannot sign in again.
  await theirs.getByLabel('Correo').fill(person.email)
  await theirs.getByLabel('Contraseña').fill(person.password)
  await theirs.getByRole('button', { name: 'Entrar' }).click()
  await expect(theirs.getByRole('alert')).toHaveText('Tu acceso a FMRoom fue retirado.')
  await expect(theirs).toHaveURL(/\/login/)
})

test('making someone admin opens /admin to them without a reload; making them member sends them away', async ({ browser }) => {
  const person = await createActivePerson('promoted')
  const theirs = await openAs(browser, person, '/settings')
  await expect(theirs.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(theirs.getByRole('link', { name: 'Administración de FMRoom' })).toHaveCount(0)

  const admin = await openAsAdmin(browser)
  await choose(admin, person.displayName, 'Hacer administrador')
  await expect(admin.getByText(`${person.displayName} ahora tiene el rol Administrador.`)).toBeVisible()

  await theirs.getByRole('link', { name: 'Administración de FMRoom' }).click()
  await expect(theirs.getByRole('heading', { level: 2, name: 'Personas' })).toBeVisible()

  await choose(admin, person.displayName, 'Hacer miembro')
  await expect(theirs).toHaveURL(/\/browse$/)
})

test('the last admin cannot step down', async ({ browser }) => {
  // Earlier runs may have left another admin: make Ana the only one again.
  const ana = await tokenFor('ana@fmroom.test')
  const asAna = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' }
  const admins = (await (await fetch(`${API_URL}/rest/v1/profiles?select=id,email&role=eq.admin&status=eq.active`, { headers: asAna })).json()) as {
    id: string
    email: string
  }[]
  for (const other of admins.filter((a) => a.email !== 'ana@fmroom.test')) {
    await fetch(`${API_URL}/rest/v1/rpc/set_company_role`, { method: 'POST', headers: asAna, body: JSON.stringify({ p_user_id: other.id, p_role: 'member' }) })
  }

  const admin = await openAsAdmin(browser)
  await choose(admin, 'Ana', 'Hacer miembro')
  await expect(admin.getByText('FMRoom necesita al menos un administrador.')).toBeVisible()
  await expect(admin.getByRole('listitem').filter({ hasText: 'ana@fmroom.test' })).toContainText('Administrador')
  // And there is no Remove on her own row.
  await admin.getByRole('button', { name: 'Acciones para Ana' }).click()
  await expect(admin.getByRole('menuitem', { name: 'Eliminar de FMRoom' })).toHaveCount(0)
})

test('an invited person can be sent the invitation again', async ({ browser }) => {
  const email = freshEmail('again')
  const admin = await openAsAdmin(browser)
  await admin.getByLabel('Correo').fill(email)
  await admin.getByRole('button', { name: 'Enviar invitación' }).click()
  await invitationTo(email)
  await expect(admin.getByRole('listitem').filter({ hasText: email })).toContainText('Invitado')

  await choose(admin, email, 'Enviar invitación de nuevo')
  await expect(admin.getByText(`Enviamos la invitación de nuevo a ${email}.`)).toBeVisible()
  await expect.poll(async () => (await emailsTo(email)).length).toBe(2)
})

for (const width of [360, 1280]) {
  test(`/admin has no sideways scroll at ${width} px, in both themes`, async ({ browser }, testInfo) => {
    const admin = await openAsAdmin(browser)
    await admin.setViewportSize({ width, height: 900 })
    await admin.goto('/settings')
    for (const theme of ['Claro', 'Oscuro']) {
      await admin.getByRole('radio', { name: theme }).check()
      await admin.getByRole('link', { name: 'Administración de FMRoom' }).click()
      await expect(admin.getByRole('heading', { level: 2, name: 'Personas' })).toBeVisible()
      await admin.waitForTimeout(400)
      const overflow = await admin.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBe(0)
      await admin.screenshot({ path: testInfo.outputPath(`admin-${width}-${theme}.png`) })
      await admin.goto('/settings')
    }
  })
}
