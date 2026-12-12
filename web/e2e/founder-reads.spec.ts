import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signIn } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, openDmFor, PUBLISHABLE_KEY, sendMessages, tokenFor } from './local-stack.ts'

// A9: the first admin (Ana, the seed's founder) reads every public and private channel, read-only;
// never a direct message. The channels are fresh, made by fresh people.
type Person = Awaited<ReturnType<typeof createActivePerson>>

async function asAna(browser: Browser, next: string, viewport = { width: 1280, height: 800 }, watch: string | null = null) {
  const page = await (await browser.newContext({ viewport })).newPage()
  // Armed before the socket opens (joinedTopic watches sockets opened after it is called).
  const live = watch ? joinedTopic(page, `realtime:channel:${watch}`) : Promise.resolve()
  await signIn(page, { who: 'ana', next })
  return { page, live }
}
const others = (page: Page) => page.getByRole('region', { name: 'Otros canales' })
const log = (page: Page) => page.getByRole('log')

test('A9: a private channel the first admin is not in: listed, read live with its tasks, written to by no means; a direct message stays hidden', async ({ browser }) => {
  const [creator, member] = await Promise.all([createActivePerson('ra9'), createActivePerson('rb9')])
  const channel = await freshChannel(creator, 'private', [member])
  const first = `Presupuesto del videoclip ${Math.random().toString(36).slice(2, 6)}`
  const [messageId] = await sendMessages(creator, channel.id, [first])
  await fetch(`${API_URL}/rest/v1/tasks`, {
    method: 'POST',
    headers: await headersFor(creator),
    body: JSON.stringify({ id: crypto.randomUUID(), channel_id: channel.id, title: 'Cerrar el presupuesto', owner_id: member.id }),
  })
  const dm = await openDmFor(creator, member.id)
  await sendMessages(creator, dm, ['Solo entre nosotros dos'])

  // Listed under "Otros canales", read-only; opening it shows the conversation.
  const { page, live } = await asAna(browser, '/channels', undefined, channel.id)
  const link = others(page).getByRole('link', { name: new RegExp(`^${channel.name}`) })
  await expect(link).toBeVisible()
  await expect(link).toContainText('Solo lectura')
  await link.click()
  await expect(page.getByRole('heading', { level: 1, name: channel.name })).toBeVisible()
  await expect(log(page).getByText(first)).toBeVisible()
  await expect(page.getByText('Solo lectura: no eres miembro de este canal.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /Escribe/ })).toHaveCount(0)

  // Live: the creator writes, it arrives.
  await live
  const next = `Llegó el master ${Math.random().toString(36).slice(2, 6)}`
  await sendMessages(creator, channel.id, [next])
  await expect(log(page).getByText(next)).toBeVisible({ timeout: 1500 })

  // Only "Copiar texto" in a message's actions: no reply, no reactions.
  const row = log(page).getByRole('listitem').filter({ hasText: first })
  await row.hover()
  await row.getByRole('button', { name: 'Acciones del mensaje' }).click()
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Copiar texto'])
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Its tasks, read-only.
  await page.getByRole('banner').getByRole('button', { name: 'Tareas' }).click()
  await expect(page.locator('li[data-task-id]').filter({ hasText: 'Cerrar el presupuesto' })).toBeVisible()
  await expect(page.getByText('Solo lectura: no eres miembro de este canal.').last()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Nueva tarea' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // By request: no sending, reacting or tasks; search finds it; the direct message stays hidden.
  const token = await tokenFor('ana@users.fmroom.invalid')
  const headers = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const post = (path: string, body: unknown) => fetch(`${API_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }).then((r) => r.status)
  expect(await post('/rest/v1/rpc/send_message', { p_id: crypto.randomUUID(), p_channel_id: channel.id, p_body: 'Hola' })).toBe(403)
  expect(await post('/rest/v1/reactions', { message_id: messageId, emoji: 'fire' })).toBe(403)
  expect(await post('/rest/v1/tasks', { id: crypto.randomUUID(), channel_id: channel.id, title: 'x', owner_id: null })).toBe(403)
  const found = (await (await fetch(`${API_URL}/rest/v1/rpc/search`, { method: 'POST', headers, body: JSON.stringify({ p_query: first }) })).json()) as { channel_id: string }[]
  expect(found.some((result) => result.channel_id === channel.id)).toBe(true)
  const dmMessages = (await (await fetch(`${API_URL}/rest/v1/messages?channel_id=eq.${dm}&select=id`, { headers })).json()) as unknown[]
  expect(dmMessages).toEqual([])
  await expect(others(page).getByRole('link')).not.toContainText([creator.displayName, member.displayName])
})

test('A9: someone who is not the first admin has no "Otros canales"', async ({ browser }) => {
  const [creator, admin] = await Promise.all([createActivePerson('rc9'), createActivePerson('rd9')])
  await freshChannel(creator, 'private', [])
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  const { signInWith } = await import('./helpers.ts')
  await signInWith(page, { ...admin, next: '/channels' })
  await expect(page.getByRole('region', { name: 'Canales', exact: true })).toBeVisible()
  await expect(others(page)).toHaveCount(0)
})

test('A9: the read-only line fits at 360 px', async ({ browser }) => {
  const creator: Person = await createActivePerson('re9')
  const channel = await freshChannel(creator, 'private', [])
  await sendMessages(creator, channel.id, ['Hola'])
  const { page } = await asAna(browser, `/c/${channel.id}`, { width: 360, height: 800 })
  await expect(page.getByText('Solo lectura: no eres miembro de este canal.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})
