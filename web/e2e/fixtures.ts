import { expect, test as base } from '@playwright/test'

// Every spec's `test`. Windows a test opens itself (`browser.newContext()`, for a second person)
// are not closed by Playwright until the worker ends; over a full run they pile up, and on this
// Mac that pushed memory into swap until the disk filled and Docker stopped (M3, M4). This closes,
// after each test, every window it opened. Set up first, it is torn down last, after Playwright's
// own `context` (and its failure screenshot).
export const test = base.extend<{ closeOpenedWindows: void }>({
  closeOpenedWindows: [
    async ({ browser }, use) => {
      const before = new Set(browser.contexts())
      await use()
      await Promise.all(browser.contexts().filter((context) => !before.has(context)).map((context) => context.close()))
    },
    { auto: true },
  ],
})

export { expect }
