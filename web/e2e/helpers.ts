import { expect, type Page } from '@playwright/test'

// The seed's invented people (supabase/seed.sql). Local stack only.
export const PEOPLE = {
  ana: 'ana@fmroom.test',
  beto: 'beto@fmroom.test',
  caro: 'caro@fmroom.test',
} as const
export const PASSWORD = 'fmroom-local'

/** Signs in through the sign-in page and waits to land on `next`. */
export async function signIn(page: Page, { who = 'beto' as keyof typeof PEOPLE, next = '/' } = {}) {
  await page.goto(`/login?redirect=${encodeURIComponent(next)}`)
  await page.getByLabel('Correo').fill(PEOPLE[who])
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** Signs in anyone (a fresh test person) through the sign-in page and waits to land on `next`. */
export async function signInWith(page: Page, { email, password, next = '/' }: { email: string; password: string; next?: string }) {
  await page.goto(`/login?redirect=${encodeURIComponent(next)}`)
  await page.getByLabel('Correo').fill(email)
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
