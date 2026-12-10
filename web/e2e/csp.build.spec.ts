import { readFileSync } from 'node:fs'
import type { BrowserContext } from '@playwright/test'
import { expect, test } from './fixtures.ts'
import { signInWith } from './helpers.ts'
import { createActivePerson, freshChannel, sendMessages, sendPicture, sendVoiceNote } from './local-stack.ts'

// P1: the built app under the headers Cloudflare Pages will serve (dist/_headers, written by the
// build). `vite preview` ignores that file, so each response is given its headers here. The worker
// is blocked: requests it answers itself would not pass through this route.

/** The headers of the `/*` rule in dist/_headers. */
function headersForEveryPath(): Record<string, string> {
  const lines = readFileSync(new URL('../dist/_headers', import.meta.url), 'utf8').split('\n')
  const start = lines.indexOf('/*')
  const headers: Record<string, string> = {}
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break
    const at = line.indexOf(':')
    headers[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return headers
}

async function underTheHeaders(context: BrowserContext) {
  const extra = headersForEveryPath()
  await context.route('http://localhost:4173/**', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), ...extra } })
  })
  await context.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { violations: string[] }).violations = seen
    document.addEventListener('securitypolicyviolation', (event) => seen.push(`${event.violatedDirective} ${event.blockedURI}`))
  })
}

test('the built app works under its content security policy, and a script from elsewhere is refused', async ({ browser }) => {
  const [ana, beto] = await Promise.all([createActivePerson('ca'), createActivePerson('cb')])
  const channel = await freshChannel(ana, 'public', [beto])
  await sendMessages(ana, channel.id, ['Hola, mira la portada y la nota'])
  await sendPicture(ana, channel.id, 'La portada')
  await sendVoiceNote(ana, channel.id)

  // A page Playwright fulfils is no longer "local" to Chrome, whose Local Network Access rule would
  // then refuse its requests to the local stack: granted here (the deployed app talks to the cloud).
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 }, permissions: ['local-network-access'] })
  await underTheHeaders(context)
  const page = await context.newPage()
  const policyErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy|Refused to/i.test(message.text())) policyErrors.push(message.text())
  })
  const response = await page.goto('/login')
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'")

  // Sign in, a conversation with a picture and a voice note, the live socket.
  await signInWith(page, { ...beto, next: `/c/${channel.id}` })
  await expect(page.getByRole('heading', { level: 1, name: channel.name })).toBeVisible()
  const log = page.getByRole('log')
  await expect(log.getByText('Hola, mira la portada y la nota')).toBeVisible()
  await expect(log.locator('img').first()).toHaveJSProperty('complete', true)
  expect(await log.locator('img').first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await log.getByRole('button', { name: 'Reproducir nota de voz' }).click()
  await page.waitForTimeout(500)
  await sendMessages(ana, channel.id, ['Llega en vivo'])
  await expect(log.getByText('Llega en vivo')).toBeVisible({ timeout: 2000 })

  // Settings and search.
  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.goto(`/search?q=portada`)
  await expect(page.getByRole('tabpanel').getByRole('link').first()).toBeVisible()

  expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([])
  expect(policyErrors).toEqual([])

  // A script from another origin is refused by the browser.
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.src = 'https://example.com/injected.js'
    document.head.append(script)
  })
  await expect.poll(() => page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([
    'script-src-elem https://example.com/injected.js',
  ])
})
