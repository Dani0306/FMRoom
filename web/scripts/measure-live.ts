// P3: the speed budgets the network or the real servers affect, measured on the live app.
// Signs in as a test account the owner made (web/.env.measure.local, never printed), works only
// in two private channels of its own (medidas-a, medidas-b) with a few invented messages, and
// archives both at the end (`--keep` leaves them for another run). Reads and writes nothing else.
// Run from web/: `npm run measure:live` (it is a run against the cloud project: the owner's go-ahead).
//
// Budget 3: repeat open with the network off (under 0.5 s on the Mac, under 1 s at 4× CPU).
// Budget 4: the sign-in page, cold, Fast 4G and 4× CPU (usable under 2.5 s; Lighthouse is `npm run lighthouse`).
// Budget 5: a channel seen before, its cached messages painted under 100 ms (4× CPU).
// Budget 6: my message on screen in the next frame, confirmed by the server in about 300 ms.
// Budget 8: the sidebar is one read; opening a channel is one read (no files here).
import { chromium, type BrowserContext, type CDPSession, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const BASE = 'https://room.forestmediarecords.com'
const keep = process.argv.includes('--keep')

function envFile(name: string): Record<string, string> {
  return Object.fromEntries(
    readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.startsWith('#'))
      .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]),
  )
}
const measure = envFile('.env.measure.local')
const cloud = envFile('.env.cloud.local')
const USERNAME = measure.MEASURE_USERNAME
const PASSWORD = measure.MEASURE_PASSWORD
if (!USERNAME || !PASSWORD) throw new Error('MEASURE_USERNAME and MEASURE_PASSWORD are missing from web/.env.measure.local')
const API = cloud.VITE_SUPABASE_URL!
const KEY = cloud.VITE_SUPABASE_PUBLISHABLE_KEY!

// DevTools' "Fast 4G" preset, and the spec's 4× CPU slowdown.
const FAST_4G = { offline: false, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9, latency: 60 * 2.75 }

const results: { budget: string; value: string; ok: boolean }[] = []
const record = (budget: string, value: string, ok: boolean) => {
  results.push({ budget, value, ok })
  console.log(`${ok ? 'pass' : 'FAIL'}  ${budget}: ${value}`)
}
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!

const log = (page: Page) => page.getByRole('log')
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Tus canales' })
const composer = (page: Page) => page.getByRole('textbox', { name: 'Escribe un mensaje' })

async function throttle(page: Page, network: boolean): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  if (network) {
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', FAST_4G)
  }
  return cdp
}

/** Waits in the page for `wanted` in the message list; resolves with the ms since `start` (performance.now()). */
const paintedAfter = (page: Page, wanted: string) =>
  page.evaluate(
    (text) =>
      new Promise<number>((resolve) => {
        const start = performance.now()
        const check = () => (document.querySelector('[role=log]')?.textContent?.includes(text) ? resolve(performance.now() - start) : requestAnimationFrame(check))
        requestAnimationFrame(check)
      }),
    wanted,
  )

async function signIn(page: Page) {
  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuario').fill(USERNAME!)
  await page.getByLabel('Contraseña').fill(PASSWORD!)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  if (new URL(page.url()).pathname === '/set-password') throw new Error('The test account must choose its own password first (sign in once by hand).')
}

/** The channel's id, creating it (private, just me) if this account has none by that name yet. */
async function ensureChannel(page: Page, name: string): Promise<string> {
  const link = sidebar(page).getByRole('link', { name: new RegExp(`^${name}\\b`) })
  if (await link.count()) {
    await link.first().click()
  } else {
    await sidebar(page).getByRole('button', { name: 'Crear canal' }).click()
    const dialog = page.getByRole('dialog', { name: 'Crear un canal' })
    await dialog.getByLabel('Nombre').fill(name)
    await dialog.getByRole('radio', { name: 'Privado' }).check()
    await dialog.getByRole('button', { name: 'Crear canal' }).click()
  }
  await page.waitForURL(/\/c\/[0-9a-f-]{36}$/)
  return page.url().split('/c/')[1]!
}

async function send(page: Page, text: string) {
  await composer(page).fill(text)
  await composer(page).press('Enter')
  await log(page).getByRole('listitem').filter({ hasText: text }).getByText('Enviando…').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {})
}

async function archive(page: Page, ids: string[]) {
  const token = await page.evaluate(() => (JSON.parse(localStorage.getItem('fmroom-auth') ?? '{}') as { access_token?: string }).access_token)
  for (const id of ids) {
    const response = await fetch(`${API}/rest/v1/channels?id=eq.${id}`, {
      method: 'PATCH',
      headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ archived_at: new Date().toISOString() }),
    })
    console.log(`archived ${id.slice(0, 8)}…: ${response.status}`)
  }
}

const browser = await chromium.launch({ channel: 'chrome' })
let context: BrowserContext | null = null
try {
  // --- Budget 4: the sign-in page, cold, throttled ---
  const cold: number[] = []
  for (let run = 0; run < 3; run++) {
    const fresh = await browser.newContext()
    const page = await fresh.newPage()
    await throttle(page, true)
    const start = Date.now()
    await page.goto(`${BASE}/login`)
    await page.getByRole('button', { name: 'Entrar' }).waitFor()
    cold.push(Date.now() - start)
    await fresh.close()
  }
  record('4 sign-in page, cold, Fast 4G + 4× CPU', `usable after ${median(cold)} ms (median of 3: ${cold.join(', ')})`, median(cold) < 2500)

  context = await browser.newContext()
  const page = await context.newPage()
  await signIn(page)
  const a = await ensureChannel(page, 'medidas-a')
  for (let i = 1; i <= 4; i++) await send(page, `Medición A ${i}`)
  const b = await ensureChannel(page, 'medidas-b')
  await send(page, 'Medición B 1')

  // --- Budget 6: sending, on a normal connection ---
  const shown: number[] = []
  const confirmed: number[] = []
  for (let i = 1; i <= 5; i++) {
    const text = `Envío ${i} ${Date.now().toString(36)}`
    await composer(page).fill(text)
    const onScreen = paintedAfter(page, text)
    let sentAt = 0
    const answered = page.waitForResponse((response) => response.url().includes('/rpc/send_message')).then(() => Date.now() - sentAt)
    sentAt = Date.now()
    await composer(page).press('Enter')
    shown.push(Math.round(await onScreen))
    confirmed.push(await answered)
  }
  record('6 my message on screen', `${median(shown)} ms after Enter (median of 5: ${shown.join(', ')})`, median(shown) < 50)
  record('6 confirmed by the server', `${median(confirmed)} ms after Enter (median of 5: ${confirmed.join(', ')}; about 300 ms)`, median(confirmed) < 600)

  // --- Budget 8: the sidebar is one read; opening a channel is one read ---
  const reads: string[] = []
  const isRead = (request: { method(): string; url(): string }) =>
    request.url().includes('/rest/v1/') &&
    (request.method() === 'GET' || (request.method() === 'POST' && request.url().includes('/rpc/') && !/\/rpc\/(mark_read|send_message|open_dm)/.test(request.url())))
  page.on('request', (request) => {
    if (isRead(request)) reads.push(new URL(request.url()).pathname)
  })
  await page.reload()
  await log(page).getByText(/Envío 5/).waitFor()
  await page.waitForTimeout(1500)
  const sidebarReads = reads.filter((path) => path.endsWith('/rpc/my_channels')).length
  record('8 the sidebar', `${sidebarReads} read of my_channels on a reload`, sidebarReads === 1)
  reads.length = 0
  await sidebar(page).getByRole('link', { name: /^medidas-a\b/ }).click()
  await log(page).getByText('Medición A 4').waitFor()
  await page.waitForTimeout(1500)
  record('8 opening a channel', `${reads.length} read${reads.length === 1 ? '' : 's'} (${reads.map((path) => path.split('/').pop()).join(', ') || 'none'})`, reads.length <= 1)

  // --- Budget 5: a channel seen before, at 4× CPU ---
  await sidebar(page).getByRole('link', { name: /^medidas-b\b/ }).click()
  await log(page).getByText('Medición B 1').waitFor()
  const cdp = await throttle(page, false)
  const switched: number[] = []
  for (const [name, wanted] of [
    ['medidas-a', 'Medición A 4'],
    ['medidas-b', 'Medición B 1'],
    ['medidas-a', 'Medición A 4'],
  ] as const) {
    switched.push(
      Math.round(
        await page.evaluate(
          ({ name, wanted }) =>
            new Promise<number>((resolve) => {
              const link = [...document.querySelectorAll('nav a')].find((anchor) => anchor.textContent?.startsWith(name)) as HTMLElement
              const start = performance.now()
              link.click()
              const check = () => (document.querySelector('[role=log]')?.textContent?.includes(wanted) ? resolve(performance.now() - start) : requestAnimationFrame(check))
              requestAnimationFrame(check)
            }),
          { name, wanted },
        ),
      ),
    )
    await page.waitForTimeout(500)
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  record('5 a channel seen before, 4× CPU', `painted ${median(switched)} ms after the press (median of 3: ${switched.join(', ')})`, median(switched) < 100)

  // --- Budget 3: repeat open, network off ---
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.goto(`${BASE}/c/${a}`)
  await log(page).getByText('Medición A 4').waitFor()
  await page.waitForTimeout(2500) // the cache is written to the device about once a second
  for (const [label, slow, limit] of [
    ['3 repeat open, network off, on the Mac', false, 500],
    ['3 repeat open, network off, 4× CPU', true, 1000],
  ] as const) {
    await context.setOffline(true)
    const throttled = slow ? await throttle(page, false) : null
    await page.goto(`${BASE}/c/${a}`)
    await log(page).getByText('Medición A 4').waitFor()
    const ms = Math.round(
      await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
        return performance.now() - nav.startTime
      }),
    )
    // performance.now() at the moment we read it is an upper bound on "on screen".
    record(label, `messages on screen within ${ms} ms of the navigation (budget ${limit} ms)`, ms < limit)
    if (throttled) await throttled.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await context.setOffline(false)
  }

  if (!keep) await archive(page, [a, b])
} finally {
  await context?.close()
  await browser.close()
}

console.log(`\n${results.filter((r) => r.ok).length} of ${results.length} pass.`)
if (results.some((r) => !r.ok)) process.exit(1)
