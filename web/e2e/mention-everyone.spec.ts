import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sql, tokenFor } from './local-stack.ts'
import { browserKeys, decryptPush, startPushService } from './push-service.ts'

// O9: @todos and @all mention every member of the conversation, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const rowOf = (page: Page, name: string) => page.getByRole('region', { name: 'Canales', exact: true }).getByRole('link', { name: new RegExp(`^${name}`) })
const message = (page: Page, text: string) => page.getByRole('log').getByRole('listitem').filter({ hasText: text })

async function open(browser: Browser, person: Person, next: string, watch: string[], width = 1280) {
  const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage()
  const ready = Promise.all(watch.map((id) => joinedTopic(page, `realtime:channel:${id}`)))
  await signInWith(page, { ...person, next })
  await ready
  return page
}

async function subscribe(person: Person, origin: string, path: string, key: ReturnType<typeof browserKeys>) {
  const saved = await fetch(`${API_URL}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: await headersFor(person),
    body: JSON.stringify({ user_id: person.id, endpoint: origin + path, p256dh: key.p256dh, auth: key.authText }),
  })
  expect(saved.status).toBe(201)
}

test('O9: @todos from the list raises every member\'s mention count with a highlighted chip; Solo menciones is pushed, muted is not; an edit takes it away', async ({ browser }) => {
  const service = await startPushService()
  try {
    const [ana, beto, caro] = await Promise.all([createActivePerson('ea9'), createActivePerson('eb9'), createActivePerson('ec9')])
    const together = await freshChannel(ana, 'public', [beto, caro])
    const elsewhere = await freshChannel(beto, 'public')
    // Beto at Solo menciones (a channel's start), Caro muted; both with a device.
    await sql(`update public.channel_members set notify = 'none' where channel_id = '${together.id}' and user_id = '${caro.id}'`)
    const keys = { beto: browserKeys(), caro: browserKeys() }
    const path = { beto: `/beto-${crypto.randomUUID().slice(0, 6)}`, caro: `/caro-${crypto.randomUUID().slice(0, 6)}` }
    await subscribe(beto, service.origin, path.beto, keys.beto)
    await subscribe(caro, service.origin, path.caro, keys.caro)

    const anaPage = await open(browser, ana, `/c/${together.id}`, [together.id])
    const betoPage = await open(browser, beto, `/c/${elsewhere.id}`, [together.id])

    // Ana types "@to": the list offers everyone first.
    await composer(anaPage).fill('@to')
    const list = anaPage.getByRole('listbox', { name: 'Personas para mencionar' })
    await expect(list.getByRole('option').first()).toContainText('Todos en este canal')
    await anaPage.keyboard.press('Enter')
    await expect(composer(anaPage)).toHaveValue('@todos ')
    await composer(anaPage).pressSequentially('reunión a las 3')
    const sentAt = Date.now()
    await anaPage.keyboard.press('Enter')

    // Beto's mention count, live; his chip highlighted once he opens it.
    await expect(rowOf(betoPage, together.name)).toHaveAccessibleName(/1 mención/, { timeout: 1000 })
    console.log(`O9: the mention count in the other browser ${Date.now() - sentAt} ms after Enter`)
    expect(decryptPush((await service.next(path.beto, 1)).body, keys.beto)).toMatchObject({ body: '@todos reunión a las 3' })
    await rowOf(betoPage, together.name).click()
    await expect(message(betoPage, 'reunión a las 3').getByText('@todos')).toHaveClass(/bg-attention/)
    // In Ana's own view it is a quiet chip, not hers.
    await expect(message(anaPage, 'reunión a las 3').getByText('@todos')).not.toHaveClass(/bg-attention/)

    // The muted one is told nothing (a quiet dot only); @all works the same.
    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(service.at(path.caro)).toHaveLength(0)
    const [id] = await (async () => {
      const response = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
        method: 'POST',
        headers: await headersFor(ana),
        body: JSON.stringify({ p_id: crypto.randomUUID(), p_channel_id: together.id, p_body: 'Mañana libre @all.' }),
      })
      const stored = (await response.json()) as { id: string; mentions: string[] }
      expect(stored.mentions.sort()).toEqual([beto.id, caro.id].sort())
      return [stored.id]
    })()

    // An edit taking the word out takes the mentions away.
    await fetch(`${API_URL}/rest/v1/messages?id=eq.${id}`, { method: 'PATCH', headers: await headersFor(ana), body: JSON.stringify({ body: 'Mañana libre.' }) })
    expect(await sql(`select count(*) from public.mentions where message_id = '${id}'`)).toBe('0')
  } finally {
    await service.close()
  }
})

test('O9: "todos" and "all" cannot be usernames', async () => {
  const token = await tokenFor('ana@users.fmroom.invalid')
  for (const username of ['todos', 'all']) {
    const response = await fetch(`${API_URL}/functions/v1/create-member`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, display_name: 'Prueba', role: 'member' }),
    })
    expect(response.ok).toBe(false)
  }
  expect(await sql(`select count(*) from public.profiles where username in ('todos', 'all')`)).toBe('0')
})

test('O9: the list row and the chip fit at 360 px', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ed9'), createActivePerson('ee9')])
  const channel = await freshChannel(ana, 'public', [beto])
  const page = await open(browser, ana, `/c/${channel.id}`, [channel.id], 360)
  await composer(page).fill('@tod')
  await expect(page.getByRole('option', { name: /Todos en este canal/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})
