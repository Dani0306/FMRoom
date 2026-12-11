import { expect, type Page } from '@playwright/test'

// The seed's invented people (supabase/seed.sql). Local stack only. They sign in with their
// username (032); these are Auth's hidden addresses behind it, which the API helpers use.
export const PEOPLE = {
  ana: 'ana@users.fmroom.invalid',
  beto: 'beto@users.fmroom.invalid',
  caro: 'caro@users.fmroom.invalid',
} as const
export const PASSWORD = 'fmroom-local'

// The seed's channels (supabase/seed.sql). Beto is in both; Ana and Caro in direccion, Beto not.
export const CHANNELS = {
  general: 'c0000000-0000-4000-8000-000000000001',
  produccion: 'c0000000-0000-4000-8000-000000000002',
  direccion: 'c0000000-0000-4000-8000-000000000003',
  anaBeto: 'c0000000-0000-4000-8000-000000000004',
} as const

/** Signs in through the sign-in page, by username, and waits to land on `next`. */
export async function signIn(page: Page, { who = 'beto' as keyof typeof PEOPLE, next = '/' } = {}) {
  await page.goto(`/login?redirect=${encodeURIComponent(next)}`)
  await page.getByLabel('Usuario').fill(who)
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/**
 * Signs in anyone (a fresh test person) through the sign-in page and waits to land on `next`.
 * Their username is the part of Auth's address before the `@` (032).
 */
export async function signInWith(page: Page, { email, password, next = '/' }: { email: string; password: string; next?: string }) {
  await page.goto(`/login?redirect=${encodeURIComponent(next)}`)
  await page.getByLabel('Usuario').fill(email.slice(0, email.indexOf('@')))
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/**
 * What this browser's persisted query cache holds under `key` (IndexedDB, idb-keyval's store).
 * The persister writes about once a second, so callers poll.
 */
export async function cachedQuery(page: Page, key: readonly unknown[]): Promise<unknown> {
  return page.evaluate(async (wanted) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('keyval-store')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const raw = await new Promise<string | undefined>((resolve) => {
      const get = db.transaction('keyval').objectStore('keyval').get('fmroom:query-cache')
      get.onsuccess = () => resolve(get.result as string | undefined)
      get.onerror = () => resolve(undefined)
    })
    db.close()
    if (!raw) return undefined
    const cache = JSON.parse(raw) as { clientState: { queries: { queryKey: unknown[]; state: { data: unknown } }[] } }
    return cache.clientState.queries.find((query) => JSON.stringify(query.queryKey) === JSON.stringify(wanted))?.state.data
  }, key)
}

/**
 * Resolves once this page's socket has joined a topic whose name contains `fragment` (the
 * server's `phx_reply` with status ok). Start it before the page opens the app.
 */
export function joinedTopic(page: Page, fragment: string): Promise<void> {
  return new Promise((resolve) => {
    page.on('websocket', (socket) => {
      socket.on('framereceived', (frame) => {
        const text = String(frame.payload)
        if (text.includes('phx_reply') && text.includes(fragment) && text.includes('"status":"ok"')) resolve()
      })
    })
  })
}

// Writes that a page makes after a conversation is on screen (O1's mark_read, O4's focus note).
const WRITES_AFTER_OPENING = ['/rpc/mark_read', '/rpc/send_message', '/rpc/open_dm']

/**
 * A request to the API that reads (budget 8 counts the reads that bring a channel to the screen;
 * writes made after it is shown are not counted, decided 2026-12-09): a GET, or a call to a
 * reading function such as channel_messages.
 */
export function isApiRead(request: { method(): string; url(): string }): boolean {
  const url = request.url()
  if (!url.includes('/rest/v1/')) return false
  if (request.method() === 'GET') return true
  return request.method() === 'POST' && url.includes('/rest/v1/rpc/') && !WRITES_AFTER_OPENING.some((write) => url.includes(write))
}
