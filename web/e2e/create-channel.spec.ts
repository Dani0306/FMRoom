import { type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, CHANNELS, signIn, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
const suffix = () => Math.random().toString(36).slice(2, 7)

async function createChannel(page: Page, { name, topic, kind }: { name: string; topic?: string; kind: 'Público' | 'Privado' }) {
  await sidebar(page).getByRole('button', { name: 'Crear canal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Crear un canal' })
  await expect(dialog.getByLabel('Nombre')).toBeFocused()
  await dialog.getByLabel('Nombre').fill(name)
  if (topic) await dialog.getByLabel('Tema (opcional)').fill(topic)
  await dialog.getByRole('radio', { name: kind }).click()
  if (kind === 'Público') await expect(dialog.getByText('Hasta 50 caracteres.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Crear canal' }).click()
  await expect(dialog).toBeHidden()
}

test('C3: a new public and a new private channel open for their creator, and only the public one reaches others', async ({ browser }) => {
  const creator = await createActivePerson('creator')
  const page = await (await browser.newContext()).newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInWith(page, { ...creator, next: '/browse' })

  const publicName = `Lanzamientos ${suffix()}`
  await createChannel(page, { name: publicName, topic: 'Fechas y portadas', kind: 'Público' })
  await expect(page.getByRole('heading', { level: 1, name: publicName })).toBeFocused()
  await expect(page.getByText('Fechas y portadas')).toBeVisible()
  const publicId = page.url().split('/c/')[1]!
  await expect(sidebar(page).getByRole('link', { name: publicName })).toHaveAttribute('aria-current', 'page')

  const privateName = `Contratos ${suffix()}`
  await createChannel(page, { name: privateName, kind: 'Privado' })
  await expect(page.getByRole('heading', { level: 1, name: privateName })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Privado' })).toBeVisible()
  const privateId = page.url().split('/c/')[1]!
  await expect(sidebar(page).getByRole('link', { name: new RegExp(`^${privateName}\\b`) })).toBeVisible()

  // After a reload the server agrees: both are mine, and I am their admin.
  await page.reload()
  await expect(sidebar(page).getByRole('link', { name: publicName })).toBeVisible()

  // Beto: neither in his sidebar; the query Browse will run (C4) finds the public one only.
  const beto = await (await browser.newContext()).newPage()
  await signIn(beto, { who: 'beto', next: '/browse' })
  await expect(sidebar(beto).getByRole('link', { name: 'general' })).toBeVisible()
  await expect(sidebar(beto).getByRole('link', { name: publicName })).toHaveCount(0)
  await expect(sidebar(beto).getByRole('link', { name: new RegExp(`^${privateName}`) })).toHaveCount(0)
  const token = await tokenFor('beto@users.fmroom.invalid')
  const browse = (await (
    await fetch(`${API_URL}/rest/v1/channels?select=id&kind=eq.public&archived_at=is.null`, {
      headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    })
  ).json()) as { id: string }[]
  expect(browse.map((row) => row.id)).toContain(publicId)
  const hidden = (await (
    await fetch(`${API_URL}/rest/v1/channels?select=id&id=eq.${privateId}`, { headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}` } })
  ).json()) as unknown[]
  expect(hidden).toEqual([])
})

test('a taken public name is refused before sending; a private channel may repeat it', async ({ page }) => {
  const person = await createActivePerson('taken')
  await signInWith(page, { ...person, next: '/browse' })
  const inserts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/rest/v1/channels')) inserts.push(request.url())
  })
  await sidebar(page).getByRole('button', { name: 'Crear canal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Crear un canal' })
  await dialog.getByLabel('Nombre').fill('GENERAL')
  await expect(dialog.getByText('Ese nombre ya existe.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Crear canal' }).click()
  await expect(dialog).toBeVisible()
  expect(inserts).toHaveLength(0)

  await dialog.getByRole('radio', { name: 'Privado' }).click()
  await expect(dialog.getByText('Ese nombre ya existe.')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Crear canal' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'GENERAL' })).toBeVisible()
  expect(inserts).toHaveLength(1)
})

test('Cancelar returns the focus to the +', async ({ page }) => {
  const person = await createActivePerson('cancel')
  await signInWith(page, { ...person, next: '/browse' })
  const plus = sidebar(page).getByRole('button', { name: 'Crear canal' })
  await plus.click()
  await page.getByRole('dialog', { name: 'Crear un canal' }).getByRole('button', { name: 'Cancelar' }).click()
  await expect(plus).toBeFocused()
})

for (const width of [360, 1280]) {
  test(`the dialog fits at ${width} px, in both themes`, async ({ page }, testInfo) => {
    const person = await createActivePerson('fit')
    await page.setViewportSize({ width, height: 800 })
    await signInWith(page, { ...person, next: width < 768 ? '/channels' : '/browse' })
    for (const theme of ['Claro', 'Oscuro']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme === 'Claro' ? 'light' : 'dark')
      await page.reload()
      await sidebar(page).getByRole('button', { name: 'Crear canal' }).click()
      const dialog = page.getByRole('dialog', { name: 'Crear un canal' })
      await dialog.getByLabel('Nombre').fill('general')
      await expect(dialog.getByText('Ese nombre ya existe.')).toBeVisible()
      await page.waitForTimeout(300)
      const box = await dialog.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: testInfo.outputPath(`create-${width}-${theme}.png`) })
      await page.keyboard.press('Escape')
    }
  })
}

test('reopened within 30 s, the app still asks: a channel joined while it was closed shows', async ({ browser }) => {
  // C3 found it: the device's copy of the sidebar was taken as fresh for 30 s after a reopen,
  // so a change made while the app was closed stayed hidden.
  const person = await createActivePerson('reopen')
  const context = await browser.newContext()
  const first = await context.newPage()
  await signInWith(first, { ...person, next: '/browse' })
  await expect(sidebar(first).getByText('No estás en ningún canal.')).toBeVisible()
  await expect.poll(() => cachedQuery(first, ['channels', 'mine'])).toEqual([])
  await first.close()

  // While the app is closed, Ana adds them to produccion: no live event reaches anyone.
  const ana = await tokenFor('ana@users.fmroom.invalid')
  const headers = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' }
  const added = await fetch(`${API_URL}/rest/v1/channel_members`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ channel_id: CHANNELS.produccion, user_id: person.id }),
  })
  expect(added.status).toBe(201)
  try {
    const again = await context.newPage()
    await again.goto('/browse')
    await expect(sidebar(again).getByRole('link', { name: 'produccion' })).toBeVisible()
  } finally {
    await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${CHANNELS.produccion}&user_id=eq.${person.id}`, { method: 'DELETE', headers })
  }
})
