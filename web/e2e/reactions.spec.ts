import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages, sql } from './local-stack.ts'

// M9: reactions, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>

async function session(browser: Browser, person: Person, next: string, watch: string[], viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const ready = Promise.all([joinedTopic(page, `realtime:user:${person.id}`), ...watch.map((id) => joinedTopic(page, `realtime:channel:${id}`))])
  await signInWith(page, { ...person, next })
  await ready
  return page
}

const row = (page: Page, text: string) => page.getByRole('log').getByRole('listitem').filter({ hasText: text })
const chip = (page: Page, text: string, name: RegExp) => row(page, text).getByRole('button', { name })

async function openActions(page: Page, text: string) {
  await row(page, text).hover()
  await row(page, text).getByRole('button', { name: 'Acciones del mensaje' }).click()
}

test('M9: a reaction reaches the other browser within a second; a chip adds and takes back; kept after a reload with no request; gone with its message', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ra'), createActivePerson('rb')])
  const channel = await freshChannel(ana, 'public', [beto])
  const text = `Master listo ${Math.random().toString(36).slice(2, 6)}`
  await sendMessages(ana, channel.id, [text])
  const anaPage = await session(browser, ana, `/c/${channel.id}`, [channel.id])
  const betoPage = await session(browser, beto, `/c/${channel.id}`, [channel.id])

  // Ana: the message's actions, then 👍.
  await openActions(anaPage, text)
  await anaPage.getByRole('menuitemcheckbox', { name: 'Me gusta' }).click()
  // Timed from Ana's own chip, drawn in the frame of the press: Playwright's wait before the click
  // (the menu item's actionability) is not the app's.
  await expect(chip(anaPage, text, /Me gusta, 1: Tú/)).toHaveAttribute('aria-pressed', 'true')
  const reactedAt = Date.now()
  await expect(chip(betoPage, text, new RegExp(`Me gusta, 1: ${ana.displayName}`))).toBeVisible({ timeout: 1000 })
  console.log(`M9: the reaction in the other browser ${Date.now() - reactedAt} ms after the press`)

  // Beto presses the chip: 2 in both, his pressed; again: back to 1.
  await chip(betoPage, text, /Me gusta/).click()
  await expect(chip(betoPage, text, /Me gusta, 2/)).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(anaPage, text, /Me gusta, 2/)).toBeVisible({ timeout: 1000 })
  await chip(betoPage, text, /Me gusta/).click()
  await expect(chip(betoPage, text, /Me gusta, 1/)).toHaveAttribute('aria-pressed', 'false')
  await expect(chip(anaPage, text, /Me gusta, 1/)).toBeVisible({ timeout: 1000 })

  // A reload brings them with the page: no request for reactions of their own.
  const asked: string[] = []
  betoPage.on('request', (request) => {
    if (request.url().includes('/rest/v1/reactions')) asked.push(request.url())
  })
  await betoPage.reload()
  await expect(chip(betoPage, text, /Me gusta, 1/)).toBeVisible()
  expect(asked).toEqual([])

  // A deleted message loses them, in both.
  await openActions(anaPage, text)
  await anaPage.getByRole('menuitem', { name: 'Eliminar' }).click()
  await anaPage.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(row(betoPage, 'Mensaje eliminado').getByRole('button', { name: /Me gusta/ })).toHaveCount(0, { timeout: 1000 })
  expect(await sql(`select count(*) from public.reactions where channel_id = '${channel.id}'`)).toBe('0')
})

test('M9: by direct request a non-member cannot react and nobody takes back another\'s; archived offers no emoji row; the keyboard reaches both', async ({ browser }) => {
  const [ana, beto, caro] = await Promise.all([createActivePerson('rc'), createActivePerson('rd'), createActivePerson('re')])
  const channel = await freshChannel(ana, 'public', [beto])
  const text = `Mezcla ${Math.random().toString(36).slice(2, 6)}`
  const [messageId] = await sendMessages(ana, channel.id, [text])

  // The keyboard: the "…", the menu, the first emoji; then the chip.
  const anaPage = await session(browser, ana, `/c/${channel.id}`, [channel.id])
  await row(anaPage, text).getByRole('button', { name: 'Acciones del mensaje' }).focus()
  await anaPage.keyboard.press('Enter')
  await expect(anaPage.getByRole('menu')).toBeFocused()
  await anaPage.keyboard.press('ArrowDown')
  await expect(anaPage.getByRole('menuitemcheckbox', { name: 'Me gusta' })).toBeFocused()
  await anaPage.keyboard.press('Enter')
  await expect(chip(anaPage, text, /Me gusta, 1/)).toHaveAttribute('aria-pressed', 'true')
  await chip(anaPage, text, /Me gusta/).focus()
  await anaPage.keyboard.press('Enter')
  await expect(chip(anaPage, text, /Me gusta/)).toHaveCount(0)
  await anaPage.keyboard.press('Escape')

  // Ana reacts again; Caro (not a member) cannot; Beto cannot take Ana's back.
  const reactAs = async (person: Person) =>
    fetch(`${API_URL}/rest/v1/reactions`, { method: 'POST', headers: await headersFor(person), body: JSON.stringify({ message_id: messageId, emoji: 'fire' }) }).then((r) => r.status)
  expect(await reactAs(ana)).toBe(201)
  expect(await reactAs(caro)).toBe(403)
  await fetch(`${API_URL}/rest/v1/reactions?message_id=eq.${messageId}`, { method: 'DELETE', headers: await headersFor(beto) })
  expect(await sql(`select count(*) from public.reactions where message_id = '${messageId}'`)).toBe('1')
  // Nor say it was someone else's.
  const forged = await fetch(`${API_URL}/rest/v1/reactions`, {
    method: 'POST',
    headers: await headersFor(beto),
    body: JSON.stringify({ message_id: messageId, emoji: 'heart', user_id: ana.id }),
  })
  expect(forged.status).toBe(403)

  // Archived: the chips still show, but nobody reacts.
  await sql(`update public.channels set archived_at = now() where id = '${channel.id}'`)
  expect(await reactAs(beto)).toBe(403)
  await anaPage.reload()
  await expect(row(anaPage, text).getByRole('img', { name: /Fuego, 1/ })).toBeVisible()
  await expect(row(anaPage, text).getByRole('button', { name: /Fuego/ })).toHaveCount(0)
  await openActions(anaPage, text)
  await expect(anaPage.getByRole('menuitem', { name: 'Copiar texto' })).toBeVisible()
  await expect(anaPage.getByRole('menuitemcheckbox')).toHaveCount(0)
})

test('M9: a message with all eight reactions wraps inside its row at 360 and 1280, in both themes', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('rf'), createActivePerson('rg')])
  const channel = await freshChannel(ana, 'public', [beto])
  const text = `Todas ${Math.random().toString(36).slice(2, 6)}`
  const [messageId] = await sendMessages(ana, channel.id, [text])
  await sql(`insert into public.reactions (message_id, channel_id, user_id, emoji)
    select '${messageId}', '${channel.id}', u, e from unnest(array['${ana.id}', '${beto.id}']::uuid[]) u, unnest(enum_range(null::public.reaction_emoji)) e`)
  for (const width of [360, 1280]) {
    for (const theme of ['light', 'dark'] as const) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: theme })
      const page = await context.newPage()
      await signInWith(page, { ...beto, next: `/c/${channel.id}` })
      const chips = row(page, text).getByRole('button', { name: /, 2:/ })
      await expect(chips).toHaveCount(8)
      for (const box of await Promise.all((await chips.all()).map((c) => c.boundingBox()))) {
        expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await context.close()
    }
  }
})
