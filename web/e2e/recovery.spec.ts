import { expect, test } from '@playwright/test'
import { createActivePerson, emailLinkTo, emailsTo, freshEmail, refresh, sessionFor } from './local-stack.ts'

const NEUTRAL = 'Si ese correo tiene cuenta en FMRoom, te enviamos un enlace. Vale 24 horas.'

test('A4: a person resets their password by email; the new one works, the old one fails, other devices cannot renew', async ({
  page,
}, testInfo) => {
  const person = await createActivePerson('recover')
  // Another device, signed in before the reset.
  const otherDevice = await sessionFor(person.email, person.password)
  expect(otherDevice.refresh_token).toBeTruthy()

  // From the sign-in page.
  await page.goto('/login')
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Recuperar contraseña' })).toBeVisible()
  await page.getByLabel('Correo').fill(person.email)
  await page.getByRole('button', { name: 'Enviar enlace' }).click()
  await expect(page.getByText(NEUTRAL)).toBeVisible()

  // The email, in Spanish then English (the invitation is the first one in the box).
  const email = await emailLinkTo(person.email, 'reset-password', { count: 2 })
  expect(email.subject).toBe('Restablece tu contraseña de FMRoom · Reset your FMRoom password')
  expect(email.text).toContain('Restablece tu contraseña')
  expect(email.text).toContain('Reset your password')
  expect(email.link).toMatch(/^http:\/\/localhost:5173\/reset-password\?token_hash=[^&]+&type=recovery$/)

  // The link: nothing happens until Continuar is pressed.
  await page.goto(email.link)
  await expect(page.getByRole('heading', { level: 1, name: 'Restablecer contraseña' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Elige una contraseña nueva' })).toBeVisible()
  await expect(page).toHaveURL(/\/reset-password$/)

  // The same password as before is refused.
  await page.getByLabel('Contraseña nueva').fill(person.password)
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()
  await expect(page.getByRole('alert')).toHaveText('Elige una contraseña distinta a la anterior.')

  const newPassword = 'a-brand-new-password'
  await page.getByLabel('Contraseña nueva').fill(newPassword)
  await page.setViewportSize({ width: 360, height: 760 })
  await page.screenshot({ path: testInfo.outputPath('reset-form-360.png') })
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()
  await expect(page).toHaveURL(/\/browse$/)

  // The other device cannot renew its session.
  expect(await refresh(otherDevice.refresh_token!)).toBeGreaterThanOrEqual(400)

  // Signed out: the old password fails with the usual message, the new one works.
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Correo').fill(person.email)
  await page.getByLabel('Contraseña').fill(person.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('El correo o la contraseña no son correctos.')
  await page.getByLabel('Contraseña').fill(newPassword)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/browse$/)
})

test('an unknown email gets exactly the same answer, and no email is sent', async ({ page }) => {
  const nobody = freshEmail('nobody')
  await page.goto('/forgot-password')
  await page.getByLabel('Correo').fill(nobody)
  await page.getByRole('button', { name: 'Enviar enlace' }).click()
  await expect(page.getByText(NEUTRAL)).toBeVisible()
  await page.waitForTimeout(1000)
  expect(await emailsTo(nobody)).toHaveLength(0)
})

test('a used or made-up recovery link says it no longer works and offers a new one', async ({ page }) => {
  await page.goto('/reset-password?token_hash=not-a-real-token&type=recovery')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('alert')).toHaveText('Este enlace ya no es válido. Pide uno nuevo.')
  await page.getByRole('link', { name: 'Pedir un enlace nuevo' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
})

test('/reset-password without a link points to asking for one', async ({ page }) => {
  await page.goto('/reset-password')
  await expect(page.getByText('Abre el enlace del correo para elegir una contraseña nueva.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pedir un enlace nuevo' })).toBeVisible()
})

for (const width of [360, 1280]) {
  test(`the recovery pages have no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/forgot-password', '/reset-password?token_hash=x&type=recovery']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBe(0)
      await page.screenshot({ path: testInfo.outputPath(`${path.split('?')[0]!.slice(1)}-${width}.png`) })
    }
  })
}
