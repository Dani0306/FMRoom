import { type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { cachedQuery, signInWith } from './helpers.ts'
import { API_URL, clientFor, createActivePerson, freshChannel, headersFor, openDmFor, removePerson, sendMessages } from './local-stack.ts'

// M3: direct messages, with fresh people (the seeded sidebars keep their order for other tests).
type Person = Awaited<ReturnType<typeof createActivePerson>>
const log = (page: Page) => page.getByRole('log')
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })
const directGroup = (page: Page) => page.getByRole('region', { name: 'Mensajes directos' })
const suffix = () => Math.random().toString(36).slice(2, 7)
const dmAddress = /\/c\/([0-9a-f-]{36})$/

/** Every topic this page's socket has joined so far (the server's ok reply), as it happens. */
function joinedTopics(page: Page): Set<string> {
  const joined = new Set<string>()
  page.on('websocket', (socket) =>
    socket.on('framereceived', (frame) => {
      const text = String(frame.payload)
      const topic = /"realtime:([^"]+)"/.exec(text)?.[1]
      if (topic && text.includes('phx_reply') && text.includes('"status":"ok"')) joined.add(topic)
    }),
  )
  return joined
}

async function openApp(browser: Browser, person: Person, next = '/', options: BrowserContextOptions = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })).newPage()
  const joined = joinedTopics(page)
  await signInWith(page, { ...person, next })
  await expect.poll(() => joined.has(`user:${person.id}`)).toBe(true)
  return { page, joined }
}

/** "+" beside Mensajes directos, find the person, press them: the conversation's address. */
async function startFromPlus(page: Page, other: Person) {
  await directGroup(page).getByRole('button', { name: 'Nuevo mensaje directo' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje directo' })
  await dialog.getByRole('searchbox', { name: 'Buscar personas' }).fill(other.displayName.toUpperCase())
  await dialog.getByRole('button', { name: `Enviar mensaje a ${other.displayName}` }).click()
  await expect(page).toHaveURL(dmAddress)
  return dmAddress.exec(page.url())![1]!
}

test('M3: two people exchange direct messages live; it reaches the other with its first message; a third sees no trace', async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('da'), createActivePerson('db'), createActivePerson('dc')])
  const { page: anaPage, joined: anaJoined } = await openApp(browser, ana)
  const { page: betoPage, joined: betoJoined } = await openApp(browser, beto)

  const id = await startFromPlus(anaPage, beto)
  await expect(anaPage.getByRole('heading', { level: 1, name: beto.displayName })).toBeFocused()
  await expect(anaPage.getByRole('banner').getByText(`@${beto.username}`)).toBeVisible()
  await expect(composer(anaPage)).toHaveAttribute('placeholder', `Escribe a ${beto.displayName}`)
  await expect(directGroup(anaPage).getByRole('link', { name: beto.displayName })).toHaveAttribute('aria-current', 'page')

  // Beto's app learns of it (and listens) at once, but lists it only with its first message.
  await expect.poll(() => betoJoined.has(`channel:${id}`)).toBe(true)
  await expect.poll(() => anaJoined.has(`channel:${id}`)).toBe(true)
  await expect(directGroup(betoPage).getByRole('link', { name: ana.displayName })).toHaveCount(0)

  const first = `Hola Beto ${suffix()}`
  await composer(anaPage).fill(first)
  const sentAt = Date.now()
  await composer(anaPage).press('Enter')
  await expect(directGroup(betoPage).getByRole('link', { name: ana.displayName })).toBeVisible({ timeout: 1000 })
  console.log(`M3: in the other person's sidebar ${Date.now() - sentAt} ms after Enter`)
  await directGroup(betoPage).getByRole('link', { name: ana.displayName }).click()
  await expect(betoPage).toHaveURL(`/c/${id}`)
  await expect(log(betoPage).getByText(first)).toBeVisible()

  const reply = `Hola Ana ${suffix()}`
  await composer(betoPage).fill(reply)
  const repliedAt = Date.now()
  await composer(betoPage).press('Enter')
  await expect(log(anaPage).getByText(reply)).toBeVisible({ timeout: 1000 })
  console.log(`M3: the reply in the first browser after ${Date.now() - repliedAt} ms`)

  // Caro: nothing in her app, nothing by a direct request, and the topic refused.
  const { page: caroPage } = await openApp(browser, caro)
  await expect(directGroup(caroPage)).toBeVisible()
  await expect(directGroup(caroPage).getByRole('link')).toHaveCount(0)
  await expect.poll(() => cachedQuery(caroPage, ['channels', 'mine'])).toEqual([])
  const headers = await headersFor(caro)
  for (const path of [`channels?id=eq.${id}`, `channel_members?channel_id=eq.${id}`, `messages?channel_id=eq.${id}`]) {
    expect(await (await fetch(`${API_URL}/rest/v1/${path}`, { headers })).json()).toEqual([])
  }
  const page = await fetch(`${API_URL}/rest/v1/rpc/channel_messages`, { method: 'POST', headers, body: JSON.stringify({ p_channel_id: id }) })
  expect(await page.json()).toEqual([])
  const { client } = await clientFor(caro.email, caro.password)
  const status = await new Promise<string>((resolve) =>
    client.channel(`channel:${id}`, { config: { private: true } }).subscribe((state) => {
      if (state !== 'CLOSED') resolve(state)
    }),
  )
  expect(status).not.toBe('SUBSCRIBED')
  await client.removeAllChannels()
})

test('starting it twice opens the same conversation: from "+", from a name on a message, from the member panel, from either side', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ta'), createActivePerson('tb')])
  const { id: channelId } = await freshChannel(ana, 'public', [beto])
  await sendMessages(beto, channelId, ['Un mensaje de Beto'])
  const { page } = await openApp(browser, ana)
  const opens: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/rpc/open_dm')) opens.push(request.url())
  })

  const id = await startFromPlus(page, beto)
  expect(opens).toHaveLength(1)

  // From his name on a message: his card, then the same conversation, with no second request.
  await page.goto(`/c/${channelId}`)
  const name = log(page).getByRole('button', { name: beto.displayName })
  await name.click()
  const card = page.getByRole('dialog', { name: beto.displayName })
  await expect(card).toContainText(`@${beto.username}`)
  await card.getByRole('button', { name: 'Enviar mensaje' }).click()
  await expect(page).toHaveURL(`/c/${id}`)
  await expect(page.getByRole('heading', { level: 1, name: beto.displayName })).toBeFocused()

  // From the member panel.
  await page.goto(`/c/${channelId}`)
  await page.getByRole('button', { name: '2 miembros' }).click()
  await page.getByRole('button', { name: `Acciones para ${beto.displayName}` }).click()
  await page.getByRole('menuitem', { name: 'Enviar mensaje' }).click()
  await expect(page).toHaveURL(`/c/${id}`)
  expect(opens).toHaveLength(1)

  // And from either side, through the database itself.
  expect(await openDmFor(beto, ana.id)).toBe(id)
  expect(await openDmFor(ana, beto.id)).toBe(id)
})

test('a direct message with a removed person stays readable and refuses a new message; none is started with them', async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('ra'), createActivePerson('rb'), createActivePerson('rc')])
  const { id: channelId } = await freshChannel(ana, 'public', [beto, caro])
  await sendMessages(beto, channelId, ['Beto en el canal'])
  await sendMessages(caro, channelId, ['Caro en el canal'])
  const id = await openDmFor(ana, beto.id)
  await sendMessages(beto, id, ['Antes de irme'])
  const { page } = await openApp(browser, ana, `/c/${id}`)
  await expect(log(page).getByText('Antes de irme')).toBeVisible()
  await expect(composer(page)).toBeVisible()

  await Promise.all([removePerson(beto.id), removePerson(caro.id)])
  // Live, through the directory: the line in place of the field, the badge in the header.
  await expect(page.getByText(`No puedes escribir aquí: ${beto.displayName} ya no está en FMRoom.`)).toBeVisible({ timeout: 3000 })
  await expect(composer(page)).toHaveCount(0)
  await expect(page.getByRole('banner').getByText('Antiguo miembro')).toBeVisible()
  await expect(log(page).getByText('Antes de irme')).toBeVisible()
  const refused = await fetch(`${API_URL}/rest/v1/rpc/send_message`, {
    method: 'POST',
    headers: await headersFor(ana),
    body: JSON.stringify({ p_id: crypto.randomUUID(), p_channel_id: id, p_body: 'hola' }),
  })
  expect(refused.ok).toBe(false)

  // Caro, removed with no conversation: her card says so and offers nothing; Beto's opens his.
  await page.goto(`/c/${channelId}`)
  await log(page).getByRole('button', { name: caro.displayName }).click()
  const caroCard = page.getByRole('dialog', { name: caro.displayName })
  await expect(caroCard.getByText('Ya no está en FMRoom.')).toBeVisible()
  await expect(caroCard.getByRole('button', { name: 'Enviar mensaje' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(log(page).getByRole('button', { name: caro.displayName })).toBeFocused()
  await log(page).getByRole('button', { name: beto.displayName }).click()
  await page.getByRole('dialog', { name: beto.displayName }).getByRole('button', { name: 'Enviar mensaje' }).click()
  await expect(page).toHaveURL(`/c/${id}`)
  await expect(log(page).getByText('Antes de irme')).toBeVisible()
})

test('an empty direct message leaves the sidebar once I go elsewhere; the dialog and the card fit at 360 and 1280 in both themes', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('wa'), createActivePerson('wb')])
  const { id: channelId } = await freshChannel(ana, 'public', [beto])
  await sendMessages(beto, channelId, ['Hola desde el canal'])
  for (const width of [360, 1280]) {
    const { page } = await openApp(browser, ana, width === 360 ? '/channels' : `/c/${channelId}`, { viewport: { width, height: 760 } })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.goto(width === 360 ? '/channels' : `/c/${channelId}`)
      await directGroup(page).getByRole('button', { name: 'Nuevo mensaje directo' }).click()
      const dialog = page.getByRole('dialog', { name: 'Nuevo mensaje directo' })
      await dialog.getByRole('searchbox', { name: 'Buscar personas' }).fill(beto.displayName)
      await page.waitForTimeout(300)
      const box = (await dialog.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: test.info().outputPath(`start-dm-${width}-${theme}.png`) })
      await dialog.getByRole('button', { name: `Enviar mensaje a ${beto.displayName}` }).click()
      await expect(page).toHaveURL(dmAddress)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

      // Gone from the list once elsewhere: nobody wrote in it.
      await page.goto(width === 360 ? '/channels' : `/c/${channelId}`)
      await expect(directGroup(page).getByRole('link', { name: beto.displayName })).toHaveCount(0)

      await page.goto(`/c/${channelId}`)
      await log(page).getByRole('button', { name: beto.displayName }).click()
      const card = page.getByRole('dialog', { name: beto.displayName })
      await expect(card.getByRole('button', { name: 'Enviar mensaje' })).toBeVisible()
      await page.waitForTimeout(300)
      const cardBox = (await card.boundingBox())!
      expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: test.info().outputPath(`person-card-${width}-${theme}.png`) })
      await page.keyboard.press('Escape')
    }
  }
})
