// The channel `/` returns to. Kept on this device only, and forgotten with the cache.
const STORAGE_KEY = 'fmroom:last-channel'

export function getLastChannel(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function setLastChannel(channelId: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, channelId)
  } catch {
    // Unavailable storage only means `/` falls back to Browse.
  }
}

export function clearLastChannel(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** Where `/` sends the person: their last channel, or Browse when there is none. */
export function homeTarget(lastChannelId: string | null) {
  return lastChannelId
    ? ({ to: '/c/$channelId', params: { channelId: lastChannelId } } as const)
    : ({ to: '/browse' } as const)
}
