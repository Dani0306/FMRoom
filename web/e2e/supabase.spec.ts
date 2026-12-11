import { expect, test } from './fixtures.ts'

// Needs the local stack running (`supabase start`). The people are the seed's
// invented ones (supabase/seed.sql); nothing here reaches a real project.
const BETO_ID = '22222222-2222-4222-8222-222222222222'

type SignInResult = { id: string | null; error: string | null }

async function signInFromThePage(
  page: import('@playwright/test').Page,
  email: string,
  password: string,
): Promise<SignInResult> {
  return page.evaluate(
    async ([email, password]) => {
      // Loads the app's own client through the dev server.
      const path = '/src/lib/supabase.ts'
      const { supabase } = await import(/* @vite-ignore */ path)
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      const id: string | null = data.user?.id ?? null
      console.log('signed in as', id)
      await supabase.auth.signOut()
      return { id, error: error ? String(error.message) : null }
    },
    [email, password] as const,
  )
}

test('the app client signs in as a seeded person', async ({ page }) => {
  const logged: string[] = []
  page.on('console', (message) => logged.push(message.text()))
  await page.goto('/')

  const result = await signInFromThePage(page, 'beto@users.fmroom.invalid', 'fmroom-local')

  expect(result).toEqual({ id: BETO_ID, error: null })
  expect(logged).toContain(`signed in as ${BETO_ID}`)
})

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/')

  const result = await signInFromThePage(page, 'beto@users.fmroom.invalid', 'not-the-password')

  expect(result.id).toBeNull()
  expect(result.error).not.toBeNull()
})
