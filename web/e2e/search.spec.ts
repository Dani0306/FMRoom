import type { Browser, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { joinedTopic, signInWith } from './helpers.ts'
import { API_URL, createActivePerson, freshChannel, headersFor, sendMessages, sql } from './local-stack.ts'

// O5: search, with fresh people and channels.
type Person = Awaited<ReturnType<typeof createActivePerson>>
const suffix = () => Math.random().toString(36).slice(2, 8)

async function searchAs(person: Person, query: string, kind: 'messages' | 'files') {
  const headers = await headersFor(person)
  const startedAt = performance.now()
  const answer = await fetch(`${API_URL}/rest/v1/rpc/search`, { method: 'POST', headers, body: JSON.stringify({ p_query: query, p_kind: kind }) })
  const took = performance.now() - startedAt
  expect(answer.status).toBe(200)
  return { rows: (await answer.json()) as { message_id: string; body: string | null; file_name: string | null }[], took }
}

/** A file row on a message, as the owner (the upload path is M6's, tested there). */
const fileOn = (messageId: string, channelId: string, name: string) =>
  sql(`insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes)
       values (gen_random_uuid(), '${messageId}', '${channelId}', 0, 'file', '${channelId}/${messageId}/${crypto.randomUUID()}.pdf', '${name}', 'application/pdf', 2048)`)

test('O5: with 50,000 messages, an unaccented word finds its message and a part finds its file in under 300 ms; nothing from a private channel I am not in @slow', async () => {
  const [ana, beto] = await Promise.all([createActivePerson('sa'), createActivePerson('sb')])
  const big = await freshChannel(ana, 'public')
  const secret = await freshChannel(beto, 'private')
  const tag = suffix()
  // 50,000 messages in one statement, as the owner, with the triggers off for the load (no
  // events, no pushes); spread over the last weeks, so the one sought is among them, not on top.
  await sql(`set session_replication_role = replica;
       insert into public.messages (id, channel_id, author_id, body, created_at)
       select gen_random_uuid(), '${big.id}', '${ana.id}',
         'Mensaje ' || i || case when i % 10 = 0 then ' con la mezcla final del master' else ' sobre la sesión de hoy' end,
         now() - make_interval(secs => i * 40)
       from generate_series(1, 50000) i;`)
  try {
    expect(await sql(`select count(*) from public.messages where channel_id = '${big.id}'`)).toBe('50000')
    const [wanted] = await sendMessages(ana, big.id, [`La canción nueva ${tag} está lista`])
    await fileOn(wanted!, big.id, `Contrato-Final_${tag}.pdf`)
    const [hidden] = await sendMessages(beto, secret.id, [`Canción secreta ${tag}`])
    await fileOn(hidden!, secret.id, `Contrato secreto_${tag}.pdf`)
    await sql('analyze public.messages; analyze public.attachments')

    // The word without its accent, and a part of the name; timed as the member, through the API.
    const times: Record<string, number[]> = { message: [], file: [] }
    for (let attempt = 0; attempt < 5; attempt++) {
      const messages = await searchAs(ana, `cancion ${tag}`, 'messages')
      expect(messages.rows.map((row) => row.body)).toEqual([`La canción nueva ${tag} está lista`])
      times.message!.push(messages.took)
      const files = await searchAs(ana, `trato ${tag}`, 'files')
      expect(files.rows.map((row) => row.file_name)).toEqual([`Contrato-Final_${tag}.pdf`])
      times.file!.push(files.took)
    }
    const report = (list: number[]) => `${Math.round(Math.min(...list))}–${Math.round(Math.max(...list))} ms`
    console.log(`O5: with 50,000 messages, the message in ${report(times.message!)}, the file in ${report(times.file!)} (5 searches each)`)
    for (const took of [...times.message!, ...times.file!]) expect(took).toBeLessThan(300)

    // A common word: a full page, still quick.
    const common = await searchAs(ana, 'mezcla', 'messages')
    expect(common.rows).toHaveLength(50)
    console.log(`O5: a word in 5,000 of them, its newest 50 in ${Math.round(common.took)} ms`)
    expect(common.took).toBeLessThan(300)

    // Beto's private channel holds the same words; Ana is not in it.
    expect((await searchAs(ana, `secreta ${tag}`, 'messages')).rows).toEqual([])
    expect((await searchAs(ana, `secreto ${tag}`, 'files')).rows).toEqual([])
    expect((await searchAs(beto, `cancion ${tag}`, 'messages')).rows.map((row) => row.body)).toEqual([`Canción secreta ${tag}`])
  } finally {
    await sql(`set session_replication_role = replica; delete from public.channels where id = '${big.id}';`)
  }
})

async function session(browser: Browser, person: Person, next: string, viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const ready = joinedTopic(page, `realtime:user:${person.id}`)
  await signInWith(page, { ...person, next })
  await ready
  return page
}
const results = (page: Page) => page.getByRole('tabpanel').getByRole('link')

test('from the sidebar to the message: marked results, this channel only, files, and the conversation opened at it', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('sc'), createActivePerson('sd')])
  const here = await freshChannel(ana, 'public', [beto])
  const elsewhere = await freshChannel(ana, 'public')
  const tag = suffix()
  const [old] = await sendMessages(beto, here.id, [`La CANCIÓN vieja ${tag}`])
  await fileOn(old!, here.id, `Portada-${tag}.pdf`)
  await sendMessages(ana, here.id, Array.from({ length: 160 }, (_, index) => `Después ${index + 1}`))
  await sendMessages(ana, elsewhere.id, [`Otra cancion ${tag} en otro canal`])

  const page = await session(browser, ana, `/c/${here.id}`)
  await expect(page.getByRole('heading', { level: 1, name: here.name })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Buscar' }).fill(`cancion ${tag}`)
  await page.getByRole('link', { name: `Buscar «cancion ${tag}» en los mensajes` }).click()
  await expect(page).toHaveURL(/\/search\?/)
  await expect(results(page)).toHaveCount(2)
  await expect(results(page).first()).toContainText(`#${elsewhere.name} · ${ana.displayName}`)
  await expect(results(page).nth(1).locator('mark').first()).toHaveText('CANCIÓN')

  // Only the conversation it was opened from.
  await page.getByRole('checkbox', { name: `Solo en #${here.name}` }).click()
  await expect(results(page)).toHaveCount(1)
  await expect(results(page).first()).toContainText(`#${here.name} · ${beto.displayName}`)

  // Files, by part of the name.
  await page.getByRole('searchbox', { name: 'Buscar mensajes y archivos' }).fill(`tada-${tag}`)
  await page.getByRole('tab', { name: 'Archivos' }).click()
  await expect(results(page)).toHaveCount(1)
  // Two words (the hyphen splits them), each marked where it is.
  await expect(results(page).first().locator('mark')).toHaveText(['tada', tag])

  // Nothing found.
  await page.getByRole('searchbox', { name: 'Buscar mensajes y archivos' }).fill(`zzqx ${tag}`)
  await expect(page.getByText('Nada encontrado.')).toBeVisible()

  // Back to the message: its conversation opens at it, three pages back, focused and marked.
  await page.getByRole('searchbox', { name: 'Buscar mensajes y archivos' }).fill(`vieja ${tag}`)
  await page.getByRole('tab', { name: 'Mensajes' }).click()
  await results(page).first().click()
  await expect(page).toHaveURL(new RegExp(`/c/${here.id}$`))
  const target = page.getByRole('log').locator(`[data-message-id="${old}"]`)
  await expect(target).toBeInViewport()
  await expect(target).toBeFocused()
  await expect(target.locator('span[aria-hidden="true"]').first()).toHaveClass(/opacity-100/)
})

for (const width of [360, 1280]) {
  test(`the search page fits at ${width} px in both themes`, async ({ browser }) => {
    const ana = await createActivePerson('se')
    const { id } = await freshChannel(ana, 'public')
    const tag = suffix()
    const long = `${'Palabralarguísimasinespacios'.repeat(8)} canción ${tag} ${'y más texto '.repeat(40)}`
    await sendMessages(ana, id, [long])
    const page = await session(browser, ana, `/search?q=${encodeURIComponent(`cancion ${tag}`)}&in=${id}`, { width, height: 800 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((choice) => localStorage.setItem('fmroom:theme', choice), theme)
      await page.reload()
      await expect(results(page)).toHaveCount(1)
      await expect(results(page).first().locator('mark')).toHaveText(['canción', tag])
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      await page.screenshot({ path: test.info().outputPath(`search-${width}-${theme}.png`) })
    }
  })
}
