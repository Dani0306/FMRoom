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
