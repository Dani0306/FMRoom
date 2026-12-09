// What was typed in each channel and not yet sent. On this device only, under one key, and
// emptied with the rest of the device's data on sign-out (lib/query.ts).
const STORAGE_KEY = 'fmroom:drafts'

function readAll(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return value && typeof value === 'object' ? (value as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function getDraft(channelId: string): string {
  return readAll()[channelId] ?? ''
}

export function setDraft(channelId: string, text: string): void {
  const all = readAll()
  if (text) all[channelId] = text
  else delete all[channelId]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Without storage the draft lasts as long as the page.
  }
}

export function clearDrafts(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clear.
  }
}
