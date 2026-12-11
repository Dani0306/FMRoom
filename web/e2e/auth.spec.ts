import { expect, test } from './fixtures.ts'
import { CHANNELS, PASSWORD, signIn, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, PUBLISHABLE_KEY } from './local-stack.ts'

test('A2: signed out, a page leads to sign-in and back; reload keeps you in; sign-out ends it', async ({ page }) => {
  await page.goto(`/c/${CHANNELS.general}`)
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible()

  await page.getByLabel('Usuario').fill('beto')
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page).toHaveURL(new RegExp(`/c/${CHANNELS.general}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()

  await page.reload()
  await expect(page).toHaveURL(new RegExp(`/c/${CHANNELS.general}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()

  await page.goto('/settings')
  await expect(page.getByText('Sesión iniciada como @beto')).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/\/login$/)

  // Everything this device kept about Beto is gone.
  const kept = await page.evaluate(() => ({
    owner: localStorage.getItem('fmroom:cache-owner'),
    lastChannel: localStorage.getItem('fmroom:last-channel'),
    session: localStorage.getItem('fmroom-auth'),
  }))
  expect(kept).toEqual({ owner: null, lastChannel: null, session: null })

  await page.goto(`/c/${CHANNELS.general}`)
  await expect(page).toHaveURL(/\/login\?redirect=/)
})

test('a session that ends in another tab sends this tab to the sign-in page, the page kept', async ({ page, context }) => {
  await signIn(page, { next: `/c/${CHANNELS.general}` })
  await expect(page.getByRole('heading', { level: 1, name: 'general' })).toBeVisible()

  const other = await context.newPage()
  await other.goto('/settings')
  await other.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(other).toHaveURL(/\/login$/)

  // The first tab hears SIGNED_OUT, re-runs its guard, and keeps where it was.
  await expect(page).toHaveURL(new RegExp(`/login\\?redirect=%2Fc%2F${CHANNELS.general}$`))
})

test('a session refused for good while the app starts sends the tab to sign-in, the page kept', async ({ page }) => {
  const person = await createActivePerson('refused')
  await signInWith(page, { ...person, next: '/browse' })
  await expect(page.getByRole('heading', { level: 1, name: 'Explorar canales' })).toBeVisible()

  // "Sign out everywhere" with this device's own token: its refresh token is revoked.
  const stored = JSON.parse((await page.evaluate(() => localStorage.getItem('fmroom-auth')))!) as { access_token: string; expires_at: number }
  const revoked = await fetch(`${API_URL}/auth/v1/logout?scope=global`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${stored.access_token}` },
  })
  expect(revoked.status).toBe(204)

  // The device now holds what it would after the token's 5 minutes: an expired access token
  // (supabase-js reads its expiry without checking the signature; the server refuses it anyway).
  const past = Math.floor(Date.now() / 1000) - 120
  const [header, payload, signature] = stored.access_token.split('.') as [string, string, string]
  const claims = { ...JSON.parse(Buffer.from(payload, 'base64url').toString()), exp: past }
  const expired = `${header}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`
  await page.evaluate(
    (value) => localStorage.setItem('fmroom-auth', value),
    JSON.stringify({ ...stored, access_token: expired, expires_at: past }),
  )

  await page.reload()
  await expect(page).toHaveURL(/\/login\?redirect=%2Fbrowse$/, { timeout: 3000 })
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  // And back where they were after signing in again.
  await page.getByLabel('Usuario').fill(person.username)
  await page.getByLabel('Contraseña').fill(person.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/browse$/)
})

test("FMR's record turns while signing in, and stops once in", async ({ page }) => {
  // Hold the sign-in request a moment, as a slow connection would.
  await page.route('**/auth/v1/token?grant_type=password', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    await route.continue()
  })
  await page.goto('/login')
  const record = page.locator('img[src="/brand/vinyl-192.webp"]')
  await expect(record).toBeVisible()
  expect(await record.evaluate((img) => getComputedStyle(img).animationName)).toBe('none')

  await page.getByLabel('Usuario').fill('beto')
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(record).toHaveAttribute('data-spinning', 'true')
  expect(await record.evaluate((img) => getComputedStyle(img).animationName)).toBe('spin')
  expect(await record.evaluate((img) => getComputedStyle(img).animationDuration)).toBe('1.8s')
  await expect(page.getByRole('status')).toHaveText('Cargando…')

  await expect(page).not.toHaveURL(/\/login/)
})

test('a signed-in person never sees the sign-in page', async ({ page }) => {
  await signIn(page)
  await page.goto('/login')
  await expect(page).toHaveURL(/\/browse$/)
})

test('a wrong password gets one message and keeps the username', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuario').fill('beto')
  await page.getByLabel('Contraseña').fill('not-the-password')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page.getByRole('alert')).toHaveText('El usuario o la contraseña no son correctos.')
  await expect(page.getByLabel('Usuario')).toHaveValue('beto')
  await expect(page.getByLabel('Contraseña')).toHaveValue('')
  await expect(page).toHaveURL(/\/login/)
})

test('an unknown username, or one that could never be, gets exactly the same message', async ({ page }) => {
  await page.goto('/login')
  for (const typed of ['nadie_aqui', 'nobody@fmroom.test']) {
    await page.getByLabel('Usuario').fill(typed)
    await page.getByLabel('Contraseña').fill('whatever')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toHaveText('El usuario o la contraseña no son correctos.')
  }
})

test('a hostile redirect lands inside the app', async ({ page }) => {
  await page.goto('/login?redirect=%2F%2Fevil.test%2Fc%2Fx')
  await page.getByLabel('Usuario').fill('beto')
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/^http:\/\/localhost:5173\/browse$/)
})

for (const width of [360, 1280]) {
  test(`the sign-in page has no sideways scroll at ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme })
      await page.reload()
      await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`login-${width}-${theme}.png`) })
    }
  })
}

test('signing out and in as someone else in the same tab shows their app, not an empty one', async ({ page }) => {
  // C3 found it: a profile asked for while the tab was signing out was cached as "nobody", and
  // the next sign-in within 30 s loaded nothing.
  const sidebar = page.getByRole('navigation', { name: 'Tus canales' })
  await signIn(page, { who: 'beto', next: `/c/${CHANNELS.general}` })
  await expect(sidebar.getByRole('button', { name: 'Crear canal' })).toBeVisible()
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.getByLabel('Usuario').fill('caro')
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(sidebar.getByRole('button', { name: 'Crear canal' })).toBeVisible()
  await expect(sidebar.getByRole('link', { name: /^direccion\b/ })).toBeVisible()
  await expect(sidebar.getByRole('link', { name: /^Caro\b/ })).toBeVisible()
})
