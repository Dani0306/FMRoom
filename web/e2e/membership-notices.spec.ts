import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sql } from './local-stack.ts'

// C6: membership notices, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>

async function session(browser: Browser, person: Person, next: string, watch: string[], viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const ready = Promise.all([joinedTopic(page, `realtime:user:${person.id}`), ...watch.map((id) => joinedTopic(page, `realtime:channel:${id}`))])
  await signInWith(page, { ...person, next })
  await ready
  return page
}
const log = (page: Page) => page.getByRole('log')
const panel = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })
const channelRow = (page: Page, name: string) => page.getByRole('region', { name: 'Canales', exact: true }).getByRole('link', { name: new RegExp(`^${name}`) })

test('C6: a join, an add, a removal and a leave each leave their line in the other browser, quiet, kept after a reload; refused by request', async ({ browser }) => {
  const [ana, beto, caro, dani] = await Promise.all([createActivePerson('ma'), createActivePerson('mb'), createActivePerson('mc'), createActivePerson('md')])
  const channel = await freshChannel(ana, 'public', [beto])
  const anaPage = await session(browser, ana, `/c/${channel.id}`, [channel.id])
  // Beto is elsewhere, so the channel's count would rise for anything that counts.
  const betoPage = await session(browser, beto, '/tasks', [channel.id])
  await expect(channelRow(betoPage, channel.name)).toBeVisible()

  // Caro joins from Browse.
  const caroPage = await session(browser, caro, '/browse', [])
  await caroPage.getByRole('searchbox', { name: 'Filtrar canales' }).fill(channel.name)
  const joinedAt = Date.now()
  await caroPage.getByRole('listitem').filter({ hasText: channel.name }).getByRole('button', { name: `Unirse a ${channel.name}` }).click()
  await expect(log(anaPage).getByText(`${caro.displayName} se unió al canal`)).toBeVisible({ timeout: 1000 })
  console.log(`C6: the join's line in the other browser ${Date.now() - joinedAt} ms after Unirse`)

  // Ana adds Dani from the panel, then removes Dani.
  await anaPage.getByRole('button', { name: '3 miembros' }).click()
  await panel(anaPage, channel.name).getByRole('button', { name: 'Agregar personas' }).click()
  await panel(anaPage, channel.name).getByRole('searchbox', { name: 'Buscar personas' }).fill(dani.displayName)
  await panel(anaPage, channel.name).getByRole('button', { name: `Agregar a ${dani.displayName}` }).click()
  await panel(anaPage, channel.name).getByRole('button', { name: 'Listo' }).click()
  await panel(anaPage, channel.name).getByRole('button', { name: `Acciones para ${dani.displayName}` }).click()
  await anaPage.getByRole('menuitem', { name: 'Quitar del canal' }).click()
  await anaPage.keyboard.press('Escape')

  // Caro leaves.
  const left = await fetch(`${API_URL}/rest/v1/channel_members?channel_id=eq.${channel.id}&user_id=eq.${caro.id}`, { method: 'DELETE', headers: await headersFor(caro) })
  expect(left.status).toBe(204)

  const expected = [
    `${ana.displayName} agregó a ${beto.displayName} al canal`,
    `${caro.displayName} se unió al canal`,
    `${ana.displayName} agregó a ${dani.displayName} al canal`,
    `${ana.displayName} sacó a ${dani.displayName} del canal`,
    `${caro.displayName} salió del canal`,
  ]
  const lines = async (page: Page) =>
    (await log(page).getByRole('listitem').allTextContents())
      .map((text) => text.replace(/\s+/g, ' ').trim())
      // Matched by how each row starts: its time follows the sentence with no space.
      .flatMap((text) => expected.filter((line) => text.startsWith(line)))
  await expect.poll(() => lines(anaPage), { timeout: 2000 }).toEqual(expected)

  // Quiet: Beto's sidebar never counted them; no push was asked for one.
  await expect(channelRow(betoPage, channel.name)).not.toHaveAccessibleName(/sin leer/)
  expect(await sql(`select count(*) from private.push_requests r join public.messages m on m.id = r.message_id where m.channel_id = '${channel.id}' and m.kind = 'member'`)).toBe('0')

  // Kept after a reload, in order.
  await anaPage.reload()
  await expect.poll(() => lines(anaPage)).toEqual(expected)

  // Nobody changes or writes one by request.
  const notice = await sql(`select id from public.messages where channel_id = '${channel.id}' and kind = 'member' order by created_at limit 1`)
  const headers = await headersFor(ana)
  expect((await fetch(`${API_URL}/rest/v1/messages?id=eq.${notice}`, { method: 'PATCH', headers, body: JSON.stringify({ deleted_at: new Date().toISOString() }) })).status).toBe(403)
  const forged = await fetch(`${API_URL}/rest/v1/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ id: crypto.randomUUID(), channel_id: channel.id, author_id: ana.id, body: '', kind: 'member', member_event: { action: 'left', user_id: beto.id } }),
  })
  expect(forged.status).toBe(403)
  expect(await sql(`select count(*) from public.messages where channel_id = '${channel.id}' and kind = 'member'`)).toBe('5')
})

test('C6: a removal from FMRoom reads as "ya no está en el canal"; a notice fits at 360 px', async ({ browser }) => {
  const [ana, gone] = await Promise.all([createActivePerson('me'), createActivePerson('mf')])
  const channel = await freshChannel(ana, 'public', [gone])
  await sql(`select public.remove_person('${gone.id}')`)
  const page = await session(browser, ana, `/c/${channel.id}`, [channel.id], { width: 360, height: 800 })
  await expect(log(page).getByText(`${gone.displayName} ya no está en el canal`)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})
