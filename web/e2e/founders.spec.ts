import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sql, tokenFor } from './local-stack.ts'

// A8: protected founders, with fresh people and channels; Ana (the seed's first admin) is the founder.
type Person = Awaited<ReturnType<typeof createActivePerson>>

async function session(browser: Browser, person: Person, next: string, viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const ready = joinedTopic(page, `realtime:user:${person.id}`)
  await signInWith(page, { ...person, next })
  await ready
  return page
}
const panel = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })

test('A8: the first admin is offered to nobody for Hacer miembro or Eliminar, and both are refused by request', async ({ browser }) => {
  const other = await createActivePerson('fa')
  await sql(`update public.profiles set role = 'admin' where id = '${other.id}'`)
  const page = await session(browser, other, '/admin')
  const row = page.getByRole('listitem').filter({ has: page.getByText('@ana', { exact: true }) })
  await expect(row).toContainText('Principal')
  await page.getByRole('button', { name: 'Acciones para Ana' }).click()
  await expect(page.getByRole('menuitem', { name: 'Restablecer contraseña' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Hacer miembro' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Eliminar de FMRoom' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  const anaId = await sql(`select id from public.profiles where founder`)
  const headers = await headersFor(other)
  const demote = await fetch(`${API_URL}/rest/v1/rpc/set_company_role`, { method: 'POST', headers, body: JSON.stringify({ p_user_id: anaId, p_role: 'member' }) })
  expect(demote.status).toBe(403)
  const remove = await fetch(`${API_URL}/functions/v1/remove-member`, {
    method: 'POST',
    headers: { ...headers, Authorization: `Bearer ${await tokenFor(other.email, other.password)}` },
    body: JSON.stringify({ user_id: anaId }),
  })
  expect(remove.status).toBe(409)
  expect(await remove.json()).toEqual({ error: 'founder' })
  expect(await sql(`select role || ' ' || status from public.profiles where founder`)).toBe('admin active')
  await sql(`update public.profiles set role = 'member' where id = '${other.id}'`)
})

test('A8: a channel\'s creator is offered to no other admin for Hacer miembro or Sacar, both refused by request; the creator can leave', async ({ browser }) => {
  const [creator, admin, member] = await Promise.all([createActivePerson('fb'), createActivePerson('fc'), createActivePerson('fd')])
  const channel = await freshChannel(creator, 'public', [admin, member])
  await sql(`update public.channel_members set role = 'admin' where channel_id = '${channel.id}' and user_id = '${admin.id}'`)

  const page = await session(browser, admin, `/c/${channel.id}`)
  await page.getByRole('button', { name: '3 miembros' }).click()
  const creatorRow = panel(page, channel.name).getByRole('listitem').filter({ hasText: creator.displayName })
  await expect(creatorRow).toContainText('Creador')
  await panel(page, channel.name).getByRole('button', { name: `Acciones para ${creator.displayName}` }).click()
  await expect(page.getByRole('menuitem', { name: 'Enviar mensaje' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Hacer miembro' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Quitar del canal' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Another member is still managed as before.
  await panel(page, channel.name).getByRole('button', { name: `Acciones para ${member.displayName}` }).click()
  await expect(page.getByRole('menuitem', { name: 'Hacer administrador' })).toBeVisible()
  await page.keyboard.press('Escape')

  // By request: the channel's other admin, and a company admin who is a member.
  const membership = `${API_URL}/rest/v1/channel_members?channel_id=eq.${channel.id}&user_id=eq.${creator.id}`
  const asAdmin = await headersFor(admin)
  expect((await fetch(membership, { method: 'PATCH', headers: asAdmin, body: JSON.stringify({ role: 'member' }) })).status).toBe(403)
  expect((await fetch(membership, { method: 'DELETE', headers: asAdmin })).status).toBe(403)
  // A fresh company admin, so the seeded people's sidebars stay as the other tests expect them.
  const companyAdmin = await createActivePerson('fg')
  await sql(`update public.profiles set role = 'admin' where id = '${companyAdmin.id}';
    insert into public.channel_members (channel_id, user_id) values ('${channel.id}', '${companyAdmin.id}');`)
  expect((await fetch(membership, { method: 'DELETE', headers: await headersFor(companyAdmin) })).status).toBe(403)
  await sql(`update public.profiles set role = 'member' where id = '${companyAdmin.id}'`)
  expect(await sql(`select role from public.channel_members where channel_id = '${channel.id}' and user_id = '${creator.id}'`)).toBe('admin')

  // The creator leaves on their own.
  expect((await fetch(membership, { method: 'DELETE', headers: await headersFor(creator) })).status).toBe(204)
  expect(await sql(`select count(*) from public.channel_members where channel_id = '${channel.id}' and user_id = '${creator.id}'`)).toBe('0')
})

for (const width of [360, 1280]) {
  test(`A8: the badges fit at ${width} px`, async ({ browser }) => {
    const [creator, admin] = await Promise.all([createActivePerson('fe'), createActivePerson('ff')])
    const channel = await freshChannel(creator, 'public', [admin])
    const page = await session(browser, admin, `/c/${channel.id}`, { width, height: 800 })
    await page.getByRole('button', { name: /2 miembros|^2$/ }).click()
    await expect(panel(page, channel.name).getByText('Creador')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
}
