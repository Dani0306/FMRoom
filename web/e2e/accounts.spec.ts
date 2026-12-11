import { expect, test } from './fixtures.ts'
import { signIn, signInWith } from './helpers.ts'
import {
  API_URL,
  createActivePerson,
  createInvitedPerson,
  DEFAULT_PASSWORD,
  freshUsername,
  mailCount,
  PUBLISHABLE_KEY,
  refresh,
  sessionFor,
  signInAddress,
  tokenFor,
} from './local-stack.ts'

// 032: accounts without email. An admin creates each person; everyone starts on the default
// password and must choose their own before the database gives them anything.

const rest = (token: string) => ({ apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' })

test('032: an admin creates a person, who must choose their own password before anything else', async ({ page, browser }) => {
  const mailBefore = await mailCount()
  const username = freshUsername('dana')

  // Ana creates them on /admin.
  await signIn(page, { who: 'ana', next: '/admin' })
  await expect(page.getByRole('heading', { level: 2, name: 'Crear persona' })).toBeVisible()
  await page.getByLabel('Nombre de usuario').fill('beto')
  await expect(page.getByText('Ya está en uso. Prueba con otro.')).toBeVisible()
  await page.getByLabel('Nombre de usuario').fill(username)
  await expect(page.getByText('Disponible.')).toBeVisible()
  await page.getByLabel('Nombre', { exact: true }).fill('Dana Prueba')
  await page.getByRole('button', { name: 'Crear persona' }).click()
  await expect(page.getByText(`Dana Prueba ya puede entrar como @${username} con la contraseña inicial.`)).toBeVisible()
  const row = page.getByRole('listitem').filter({ hasText: `@${username}` })
  await expect(row).toContainText('Esperando primer ingreso')

  // In their own browser, with the default password: only /set-password.
  const dana = await (await browser.newContext()).newPage()
  await signInWith(dana, { email: signInAddress(username), password: DEFAULT_PASSWORD })
  await expect(dana).toHaveURL(/\/set-password$/)
  await expect(dana.getByRole('heading', { level: 1, name: 'Elige tu contraseña' })).toBeVisible()
  await expect(dana.getByText('Hola, Dana Prueba.', { exact: false })).toBeVisible()
  await dana.goto('/c/anything')
  await expect(dana).toHaveURL(/\/set-password$/)

  // The database gives that session nothing but their own profile, and refuses to finish it.
  const token = await tokenFor(signInAddress(username), DEFAULT_PASSWORD)
  const profiles = (await (await fetch(`${API_URL}/rest/v1/profiles?select=username,status`, { headers: rest(token) })).json()) as unknown[]
  expect(profiles).toEqual([{ username, status: 'invited' }])
  expect(await (await fetch(`${API_URL}/rest/v1/messages?select=id`, { headers: rest(token) })).json()).toEqual([])
  expect(await (await fetch(`${API_URL}/rest/v1/channels?select=id`, { headers: rest(token) })).json()).toEqual([])
  const skip = await fetch(`${API_URL}/rest/v1/rpc/finish_setup`, { method: 'POST', headers: rest(token), body: '{}' })
  expect(skip.status).toBe(400)
  expect(((await skip.json()) as { hint: string }).hint).toBe('password_unchanged')

  // The given password is refused as their own; a new one lets them in.
  await dana.getByLabel('Contraseña nueva').fill(DEFAULT_PASSWORD)
  await dana.getByRole('button', { name: 'Guardar y entrar' }).click()
  await expect(dana.getByRole('alert')).toHaveText('Elige una contraseña distinta a la que te dieron.')
  await dana.getByLabel('Contraseña nueva').fill('danas-own-password')
  await dana.getByRole('button', { name: 'Guardar y entrar' }).click()
  await expect(dana).toHaveURL(/\/browse$/)
  await expect(row).not.toContainText('Esperando primer ingreso')

  // The default no longer works; theirs does.
  expect((await sessionFor(signInAddress(username), DEFAULT_PASSWORD)).status).toBe(400)
  await dana.goto('/settings')
  await dana.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(dana).toHaveURL(/\/login$/)
  await signInWith(dana, { email: signInAddress(username), password: 'danas-own-password' })
  await expect(dana).toHaveURL(/\/browse$/)

  expect(await mailCount()).toBe(mailBefore)
})

test("032: an admin's reset sends the person's open tab to sign-in, back on the default password", async ({ page, browser }) => {
  const person = await createActivePerson('reset')
  const theirs = await (await browser.newContext()).newPage()
  await signInWith(theirs, { email: person.email, password: person.password })
  await expect(theirs).toHaveURL(/\/browse$/)
  const otherDevice = await sessionFor(person.email, person.password)

  await signIn(page, { who: 'ana', next: '/admin' })
  await page.getByRole('button', { name: `Acciones para ${person.displayName}` }).click()
  await page.getByRole('menuitem', { name: 'Restablecer contraseña' }).click()
  const dialog = page.getByRole('dialog', { name: `¿Restablecer la contraseña de ${person.displayName}?` })
  await dialog.getByRole('button', { name: 'Restablecer' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('listitem').filter({ hasText: `@${person.username}` })).toContainText('Esperando primer ingreso')

  // Their open tab leaves at once and says why; another device can no longer renew.
  await expect(theirs).toHaveURL(/\/login\?reason=reset$/, { timeout: 5_000 })
  await expect(theirs.getByRole('alert')).toContainText('Un administrador restableció tu contraseña.')
  expect(await refresh(otherDevice.refresh_token!)).toBe(400)

  // Their own password is gone; the default leads to /set-password again.
  expect((await sessionFor(person.email, person.password)).status).toBe(400)
  await signInWith(theirs, { email: person.email, password: DEFAULT_PASSWORD })
  await expect(theirs).toHaveURL(/\/set-password$/)
})

test('032: an admin renames a person, who then signs in with the new name only', async ({ page }) => {
  const person = await createActivePerson('rename')
  const renamed = freshUsername('nuevo')

  await signIn(page, { who: 'ana', next: '/admin' })
  await page.getByRole('button', { name: `Acciones para ${person.displayName}` }).click()
  await page.getByRole('menuitem', { name: 'Cambiar usuario' }).click()
  const dialog = page.getByRole('dialog', { name: `Cambiar el usuario de ${person.displayName}` })
  const field = dialog.getByLabel('Nombre de usuario')
  await expect(field).toHaveValue(person.username)
  await field.fill('caro')
  await expect(dialog.getByText('Ya está en uso. Prueba con otro.')).toBeVisible()
  await field.fill(renamed)
  await expect(dialog.getByText('Disponible.')).toBeVisible()
  await field.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('listitem').filter({ hasText: `@${renamed}` })).toBeVisible()

  expect((await sessionFor(signInAddress(person.username), person.password)).status).toBe(400)
  expect((await sessionFor(signInAddress(renamed), person.password)).status).toBe(200)
})

test('032: a person cannot change their own username, by the app or by a direct request', async ({ page }) => {
  const person = await createActivePerson('fixed')
  await signInWith(page, { email: person.email, password: person.password, next: '/settings' })
  await expect(page.getByText(`@${person.username}`, { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Nombre de usuario' })).toHaveCount(0)

  const token = await tokenFor(person.email, person.password)
  const attempt = await fetch(`${API_URL}/rest/v1/profiles?id=eq.${person.id}`, {
    method: 'PATCH',
    headers: rest(token),
    body: JSON.stringify({ username: freshUsername('mine') }),
  })
  expect(attempt.status).toBe(403)
  const [mine] = (await (await fetch(`${API_URL}/rest/v1/profiles?id=eq.${person.id}&select=username`, { headers: rest(token) })).json()) as {
    username: string
  }[]
  expect(mine!.username).toBe(person.username)
})

test('032: Settings changes the password with the current one, and refuses a wrong one', async ({ page }) => {
  const person = await createActivePerson('change')
  await signInWith(page, { email: person.email, password: person.password, next: '/settings' })

  await page.getByLabel('Contraseña actual').fill('not-my-password')
  await page.getByLabel('Contraseña nueva').fill('a-brand-new-one')
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(page.getByRole('alert')).toHaveText('La contraseña actual no es correcta.')
  await expect(page.getByLabel('Contraseña actual')).toBeFocused()

  await page.getByLabel('Contraseña actual').fill(person.password)
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(page.getByText('Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.')).toBeVisible()

  expect((await sessionFor(person.email, person.password)).status).toBe(400)
  expect((await sessionFor(person.email, 'a-brand-new-one')).status).toBe(200)
})

test('create-member and update-member refuse whoever is not an active admin', async () => {
  const call = (name: string, token: string | null, body: unknown) =>
    fetch(`${API_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : { apikey: PUBLISHABLE_KEY }) },
      body: JSON.stringify(body),
    })
  const ana = await tokenFor('ana@users.fmroom.invalid')
  const beto = await tokenFor('beto@users.fmroom.invalid')
  const body = { username: freshUsername('x'), display_name: 'X', role: 'member' }

  expect((await call('create-member', null, body)).status).toBe(401)
  expect((await call('create-member', beto, body)).status).toBe(403)
  expect((await call('create-member', ana, { ...body, username: 'Not Valid' })).status).toBe(400)
  expect((await call('create-member', ana, { ...body, username: 'caro' })).status).toBe(409)

  const invited = await createInvitedPerson('target')
  expect((await call('update-member', beto, { action: 'reset_password', user_id: invited.id })).status).toBe(403)
  const self = await call('update-member', ana, { action: 'reset_password', user_id: '11111111-1111-4111-8111-111111111111' })
  expect(self.status).toBe(400)
  expect((await call('update-member', ana, { action: 'rename', user_id: invited.id, username: 'beto' })).status).toBe(409)
})

test("a direct call to Auth's sign-up is refused", async () => {
  const response = await fetch(`${API_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: signInAddress(freshUsername('signup')), password: 'a-password-123' }),
  })
  expect(response.status).toBe(422)
  expect(((await response.json()) as { error_code: string }).error_code).toBe('signup_disabled')
})

test('a member is sent away from /admin', async ({ page }) => {
  await signIn(page, { who: 'beto' })
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/browse$/)
})

test('/forgot-password says to ask an admin, and nothing is sent', async ({ page }) => {
  const before = await mailCount()
  await page.goto('/login')
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
  await expect(page.getByText('FMRoom no envía correos. Pide a un administrador de FMRoom que restablezca tu contraseña.')).toBeVisible()
  await page.getByRole('link', { name: 'Volver a iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await mailCount()).toBe(before)
})

for (const width of [360, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the account pages have no sideways scroll at ${width} px, ${colorScheme}`, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme })
      const page = await context.newPage()
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      const shot = async (name: string) => {
        // Colours ease for 200 ms when the theme settles.
        await page.waitForTimeout(250)
        await page.screenshot({ path: testInfo.outputPath(`${name}-${width}-${colorScheme}.png`), fullPage: true })
      }

      await page.goto('/forgot-password')
      await expect(page.getByRole('link', { name: 'Volver a iniciar sesión' })).toBeVisible()
      expect(await overflow()).toBe(0)
      await shot('forgot')

      const invited = await createInvitedPerson('layout')
      await signInWith(page, { email: invited.email, password: invited.password })
      await expect(page.getByRole('button', { name: 'Guardar y entrar' })).toBeVisible()
      expect(await overflow()).toBe(0)
      await shot('set-password')
      await page.getByRole('button', { name: 'Cerrar sesión' }).click()
      await expect(page).toHaveURL(/\/login$/)

      await signIn(page, { who: 'ana', next: '/admin' })
      await expect(page.getByRole('button', { name: 'Crear persona' })).toBeVisible()
      expect(await overflow()).toBe(0)
      await shot('admin')
    })
  }
}
