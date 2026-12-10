import { afterEach, describe, expect, it, vi } from 'vitest'

// jsdom has no IndexedDB: a Map stands in for idb-keyval.
const store = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (key: string) => store.get(key),
  set: async (key: string, value: unknown) => void store.set(key, value),
  del: async (key: string) => void store.delete(key),
}))

const { clearLocalData, decideOwner, keepNewestPages, queryClient } = await import('./query.ts')
const { getLastChannel, setLastChannel } = await import('./last-channel.ts')

const ANA = '11111111-1111-4111-8111-111111111111'
const BETO = '22222222-2222-4222-8222-222222222222'

afterEach(() => {
  store.clear()
  localStorage.clear()
  queryClient.clear()
})

describe('whose cache it is', () => {
  it('belongs to the first person seen', () => {
    expect(decideOwner(null, 'INITIAL_SESSION', ANA)).toEqual({ clear: false, owner: ANA })
  })

  it('is kept for the same person', () => {
    expect(decideOwner(ANA, 'SIGNED_IN', ANA)).toEqual({ clear: false, owner: ANA })
    expect(decideOwner(ANA, 'TOKEN_REFRESHED', ANA)).toEqual({ clear: false, owner: ANA })
  })

  it('is emptied when a different person signs in', () => {
    expect(decideOwner(ANA, 'SIGNED_IN', BETO)).toEqual({ clear: true, owner: BETO })
    expect(decideOwner(ANA, 'INITIAL_SESSION', BETO)).toEqual({ clear: true, owner: BETO })
  })

  it('is emptied on sign-out', () => {
    expect(decideOwner(ANA, 'SIGNED_OUT', null)).toEqual({ clear: true, owner: null })
  })

  it('is kept when the session is missing but nobody signed out (offline, expired token)', () => {
    expect(decideOwner(ANA, 'INITIAL_SESSION', null)).toEqual({ clear: false, owner: ANA })
  })
})

describe('clearLocalData', () => {
  it('empties the cache in memory, on disk and the last channel', async () => {
    queryClient.setQueryData(['probe'], 'private')
    store.set('fmroom:query-cache', '{"clientState":{}}')
    setLastChannel('abc')

    await clearLocalData()

    expect(queryClient.getQueryData(['probe'])).toBeUndefined()
    expect(store.has('fmroom:query-cache')).toBe(false)
    expect(getLastChannel()).toBeNull()
  })
})

describe('what is written to the device', () => {
  const query = (queryKey: unknown[], data: unknown) => ({ queryKey, queryHash: JSON.stringify(queryKey), state: { data } })
  const persisted = (queries: ReturnType<typeof query>[]) =>
    ({ buster: 'v3', timestamp: 0, clientState: { mutations: [], queries } }) as unknown as Parameters<typeof keepNewestPages>[0]

  it("a conversation's newest page only; never file addresses (M6) or search results (O5)", () => {
    const kept = keepNewestPages(
      persisted([
        query(['messages', 'general'], { pages: [['new'], ['old']], pageParams: [null, 'cursor'] }),
        query(['files', 'general'], { a: 'https://signed' }),
        query(['search', 'messages', 'cancion', null], { pages: [['hit']], pageParams: [null] }),
        query(['channels', 'mine'], [{ id: 'general' }]),
      ]),
    )
    expect(kept.clientState.queries.map((item) => item.queryKey[0])).toEqual(['messages', 'channels'])
    expect(kept.clientState.queries[0]!.state.data).toEqual({ pages: [['new']], pageParams: [null] })
  })
})
