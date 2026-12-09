import { expect, test } from '@playwright/test'
import { signIn } from './helpers.ts'
import { API_URL, freshEmail, invitationTo, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

test('A3: an admin invites, the email arrives, its link creates a working account', async ({ page, browser }, testInfo) => {
  const email = freshEmail()
  const username = `u_${Math.random().toString(36).slice(2, 10)}`

  // Ana invites from /admin.
  await signIn(page, { who: 'ana', next: '/admin' })
  await expect(page.getByRole('heading', { level: 2, name: 'Invitar a alguien' })).toBeVisible()
  await page.getByLabel('Correo').fill(email)
  await page.getByRole('button', { name: 'Enviar invitación' }).click()
  await expect(page.getByRole('status')).toHaveText(`Invitación enviada a ${email}.`)

  // The email, in Spanish then English.
  const invitation = await invitationTo(email)
  expect(invitation.subject).toBe("Te invitaron a FMRoom · You're invited to FMRoom")
  expect(invitation.text).toContain('Te invitaron a FMRoom')
  expect(invitation.text).toContain("You're invited to FMRoom")
  expect(invitation.link).toMatch(/^http:\/\/localhost:5173\/accept-invite\?token_hash=[^&]+&type=invite$/)

  // The invitee, in their own browser.
  const invitee = await (await browser.newContext()).newPage()
  await invitee.goto(invitation.link)
  await expect(invitee.getByRole('heading', { level: 1, name: 'Te invitaron a FMRoom' })).toBeVisible()
  await invitee.getByRole('button', { name: 'Aceptar invitación' }).click()
  await expect(invitee.getByRole('heading', { level: 1, name: 'Crea tu cuenta' })).toBeVisible()
  await expect(invitee).toHaveURL(/\/accept-invite$/)

  await invitee.getByLabel('Tu nombre').fill('Diego Prueba')
  await invitee.getByLabel('Nombre de usuario').fill('beto')
  await expect(invitee.getByText('Ya está en uso. Prueba con otro.')).toBeVisible()
  await invitee.getByLabel('Nombre de usuario').fill(username)
  await expect(invitee.getByText('Disponible.')).toBeVisible()
  await invitee.getByLabel('Contraseña').fill('a-new-password')
  await invitee.setViewportSize({ width: 360, height: 760 })
  await invitee.screenshot({ path: testInfo.outputPath('accept-form-360.png') })
  await invitee.getByRole('button', { name: 'Entrar a FMRoom' }).click()

  await expect(invitee).toHaveURL(/\/browse$/)

  // Signed out, they sign in again with the password they chose.
  await invitee.goto('/settings')
  await invitee.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(invitee).toHaveURL(/\/login$/)
  await invitee.getByLabel('Correo').fill(email)
  await invitee.getByLabel('Contraseña').fill('a-new-password')
  await invitee.getByRole('button', { name: 'Entrar' }).click()
  await expect(invitee).toHaveURL(/\/browse$/)
})

test('a member is sent away from /admin', async ({ page }) => {
  await signIn(page, { who: 'beto' })
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/browse$/)
})

test('a used or made-up invitation link says it no longer works', async ({ page }) => {
  await page.goto('/accept-invite?token_hash=not-a-real-token&type=invite')
  await page.getByRole('button', { name: 'Aceptar invitación' }).click()
  await expect(page.getByRole('alert')).toContainText('Este enlace ya no es válido.')
})

test('invite-member refuses whoever is not an active admin, and sends again for someone invited', async () => {
  const url = `${API_URL}/functions/v1/invite-member`
  const call = (token: string | null, body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : { apikey: PUBLISHABLE_KEY }) },
      body: JSON.stringify(body),
    })
  const ana = await tokenFor('ana@fmroom.test')
  const beto = await tokenFor('beto@fmroom.test')
  const email = freshEmail('again')

  expect((await call(null, { email, role: 'member' })).status).toBe(401)
  expect((await call(beto, { email, role: 'member' })).status).toBe(403)
  expect((await call(ana, { email: 'not-an-email', role: 'member' })).status).toBe(400)
  expect((await call(ana, { email: 'CARO@fmroom.test', role: 'member' })).status).toBe(409)

  const first = await call(ana, { email, role: 'member' })
  expect(await first.json()).toEqual({ status: 'invited' })
  const again = await call(ana, { email, role: 'member' })
  expect(await again.json()).toEqual({ status: 'sent_again' })
  expect((await invitationTo(email, { count: 2 })).count).toBe(2)
})

test("a direct call to Auth's sign-up is refused", async () => {
  const response = await fetch(`${API_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: freshEmail('signup'), password: 'a-password-123' }),
  })
  expect(response.status).toBe(422)
  expect(((await response.json()) as { error_code: string }).error_code).toBe('signup_disabled')
})

for (const width of [360, 1280]) {
  test(`the invitation pages and /admin have no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

    await page.goto('/accept-invite?token_hash=x&type=invite')
    await expect(page.getByRole('button', { name: 'Aceptar invitación' })).toBeVisible()
    expect(await overflow()).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`accept-start-${width}.png`) })

    await signIn(page, { who: 'ana', next: '/admin' })
    await expect(page.getByRole('button', { name: 'Enviar invitación' })).toBeVisible()
    expect(await overflow()).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`admin-${width}.png`) })
  })
}
