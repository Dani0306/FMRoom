import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, signInWith } from './helpers.ts'
import { API_URL, avatarAddress, clientFor, createActivePerson, invitedSession, PUBLISHABLE_KEY } from './local-stack.ts'

type Profile = { id: string; username: string; display_name: string; avatar_path: string | null }

/** Joins `directory` as private and waits until the join is answered. */
function join(channel: RealtimeChannel) {
  return new Promise<string>((resolve) =>
    channel.subscribe((status) => {
      if (status !== 'CLOSED') resolve(status)
    }),
  )
}

test('A5: a profile change reaches another signed-in client live, without the email', async () => {
  const person = await createActivePerson('live')
  const watcher = await createActivePerson('watcher')
  const { client: theirs, id } = await clientFor(person.email, person.password)
  const { client: mine } = await clientFor(watcher.email, watcher.password)

  const received: { at: number; payload: Record<string, unknown> }[] = []
  const channel = mine
    .channel('directory', { config: { private: true } })
    .on('broadcast', { event: 'profile_changed' }, (message) => received.push({ at: Date.now(), payload: message.payload }))
  expect(await join(channel)).toBe('SUBSCRIBED')

  const sentAt = Date.now()
  const { error } = await theirs.from('profiles').update({ display_name: 'Nombre en vivo' }).eq('id', id)
  expect(error).toBeNull()

  await expect.poll(() => received.find((event) => event.payload.id === id)).toBeTruthy()
  const event = received.find((item) => item.payload.id === id)!
  expect(event.at - sentAt).toBeLessThan(1000)
  expect(event.payload).toMatchObject({ id, display_name: 'Nombre en vivo', username: person.username, status: 'active' })
  expect(event.payload).not.toHaveProperty('email')
  expect(event.payload).not.toHaveProperty('locale')
  await mine.removeAllChannels()
})

test('a person who is not active is refused the directory topic', async () => {
  const invited = await invitedSession()
  const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  await client.auth.setSession({ access_token: invited.accessToken, refresh_token: invited.refreshToken })
  const channel = client.channel('directory', { config: { private: true } })
  expect(await join(channel)).not.toBe('SUBSCRIBED')
  await client.removeAllChannels()
})

/** A 3000 × 2000 photo-like PNG (gradients, shapes, a little grain) drawn in the page: megabytes. */
async function bigPicture(page: Page, seed = 1) {
  const base64 = await page.evaluate((seed) => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 2000
    const context = canvas.getContext('2d')!
    const sky = context.createLinearGradient(0, 0, 3000, 2000)
    sky.addColorStop(0, `hsl(${seed * 40} 60% 70%)`)
    sky.addColorStop(1, `hsl(${seed * 40 + 120} 50% 30%)`)
    context.fillStyle = sky
    context.fillRect(0, 0, 3000, 2000)
    for (let i = 0; i < 40; i++) {
      context.fillStyle = `hsl(${(i * 37 + seed * 11) % 360} 55% ${30 + (i % 5) * 10}%)`
      context.beginPath()
      context.arc((i * 733) % 3000, (i * 491) % 2000, 60 + ((i * 97) % 260), 0, Math.PI * 2)
      context.fill()
    }
    const grain = context.getImageData(0, 0, 3000, 2000)
    for (let i = 0; i < grain.data.length; i += 4) grain.data[i] = Math.min(255, grain.data[i]! + ((i * 2654435761) % 9))
    context.putImageData(grain, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, seed)
  return { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

const myProfile = (page: Page) => cachedQuery(page, ['members', 'me']) as Promise<Profile | undefined>

test('A5: changes show at once in my app and reach another browser’s directory without a reload', async ({ browser }, testInfo) => {
  test.setTimeout(60_000)
  const person = await createActivePerson('settings')
  const other = await createActivePerson('other')

  const me = await (await browser.newContext()).newPage()
  await signInWith(me, { email: person.email, password: person.password, next: '/settings' })
  const them = await (await browser.newContext()).newPage()
  await signInWith(them, { email: other.email, password: other.password, next: '/browse' })
  // Their app has loaded the directory with me in it.
  await expect
    .poll(async () => ((await cachedQuery(them, ['members', 'directory'])) as Profile[] | undefined)?.some((p) => p.username === person.username))
    .toBe(true)

  // Name and username.
  await expect(me.getByRole('heading', { level: 2, name: 'Perfil' })).toBeVisible()
  const save = me.getByRole('button', { name: 'Guardar cambios' })
  await expect(save).toBeDisabled()
  await me.getByLabel('Tu nombre').fill('Nombre Nuevo')
  await me.getByLabel('Nombre de usuario').fill('beto')
  await expect(me.getByText('Ya está en uso. Prueba con otro.')).toBeVisible()
  const newUsername = `n_${Math.random().toString(36).slice(2, 10)}`
  await me.getByLabel('Nombre de usuario').fill(newUsername)
  await expect(me.getByText('Disponible.')).toBeVisible()
  await save.click()
  await expect(me.getByText('Cambios guardados.')).toBeVisible()
  await expect(save).toBeDisabled()
  await expect(me.getByLabel('Tu nombre')).toHaveValue('Nombre Nuevo')

  // The other browser's directory has it, with no reload.
  await expect
    .poll(async () => ((await cachedQuery(them, ['members', 'directory'])) as Profile[]).find((p) => p.username === newUsername)?.display_name, {
      timeout: 5000,
    })
    .toBe('Nombre Nuevo')

  // A picture: shown at once, stored small, and in the other browser's directory.
  await me.locator('input[type=file]').setInputFiles(await bigPicture(me))
  const picture = me.getByRole('img', { name: 'Nombre Nuevo' })
  await expect(picture).toHaveAttribute('src', /\/storage\/v1\/object\/public\/avatars\//, { timeout: 10_000 })
  await expect.poll(async () => (await myProfile(me))?.avatar_path).toBeTruthy()
  const firstPath = (await myProfile(me))!.avatar_path!
  const stored = await fetch(avatarAddress(firstPath))
  expect(stored.ok).toBe(true)
  // Chrome makes WebP; Safari would make JPEG (see avatar-image.ts).
  expect(firstPath).toMatch(/\.webp$/)
  expect(stored.headers.get('content-type')).toBe('image/webp')
  expect((await stored.arrayBuffer()).byteLength).toBeLessThan(100 * 1024)
  await expect
    .poll(async () => ((await cachedQuery(them, ['members', 'directory'])) as Profile[]).find((p) => p.username === newUsername)?.avatar_path)
    .toBe(firstPath)

  // A second picture replaces the first; the first file is gone.
  await me.locator('input[type=file]').setInputFiles(await bigPicture(me, 2))
  await expect.poll(async () => (await myProfile(me))?.avatar_path, { timeout: 10_000 }).not.toBe(firstPath)
  const secondPath = (await myProfile(me))!.avatar_path!
  await expect.poll(async () => (await fetch(avatarAddress(firstPath))).ok).toBe(false)

  await me.setViewportSize({ width: 360, height: 760 })
  await me.screenshot({ path: testInfo.outputPath('settings-360-light.png'), fullPage: true })

  // Remove it: the initials come back, the file is gone, the focus stays on the page.
  await me.getByRole('button', { name: 'Quitar foto' }).click()
  await expect(me.getByRole('img', { name: 'Nombre Nuevo' })).toHaveCount(0)
  await expect(me.getByRole('button', { name: 'Cambiar foto' })).toBeFocused()
  await expect.poll(async () => (await fetch(avatarAddress(secondPath))).ok).toBe(false)

  // The language: at once, kept after a reload, and on another device of mine.
  await me.getByRole('radio', { name: 'English' }).click()
  await expect(me.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect.poll(async () => ((await myProfile(me)) as { locale?: string } | undefined)?.locale).toBe('en')
  await me.reload()
  await expect(me.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

  const myOtherDevice = await (await browser.newContext()).newPage()
  await signInWith(myOtherDevice, { email: person.email, password: person.password, next: '/settings' })
  await expect(myOtherDevice.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(myOtherDevice.locator('html')).toHaveAttribute('lang', 'en')
})

test('a file that is not a picture is refused with a message', async ({ page }) => {
  const person = await createActivePerson('notpic')
  await signInWith(page, { email: person.email, password: person.password, next: '/settings' })
  await page.locator('input[type=file]').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') })
  await expect(page.getByRole('alert')).toHaveText('No se pudo leer esa imagen. Prueba con otra.')
})

for (const width of [360, 1280]) {
  test(`Settings has no sideways scroll at ${width} px, in both themes`, async ({ page }, testInfo) => {
    const person = await createActivePerson('wide')
    await page.setViewportSize({ width, height: 900 })
    await signInWith(page, { email: person.email, password: person.password, next: '/settings' })
    for (const theme of ['Claro', 'Oscuro']) {
      await page.getByRole('radio', { name: theme }).check()
      await expect(page.getByRole('heading', { level: 2, name: 'Perfil' })).toBeVisible()
      // Colours ease over 200 ms when the theme changes: shoot what stays, not the change.
      await page.waitForTimeout(400)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBe(0)
      await page.screenshot({ path: testInfo.outputPath(`settings-${width}-${theme}.png`), fullPage: true })
    }
  })
}
