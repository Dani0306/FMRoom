import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient } from '@tanstack/react-query'
import type { AuthChangeEvent, SupabaseClient } from '@supabase/supabase-js'
import { del, get, set } from 'idb-keyval'
import { clearDrafts } from '@/lib/drafts.ts'
import { clearLastChannel } from '@/lib/last-channel.ts'
import { unsubscribeDevice } from './push-device.ts'

const WEEK = 7 * 24 * 60 * 60 * 1000

/** Raise this whenever the shape of anything cached changes: old caches are then discarded. */
export const CACHE_VERSION = 'v5' // v5: messages carry their kind and a task notice's snapshot (O7)

export const queryClient = new QueryClient({
  defaultOptions: {
    // Must be at least the persister's maxAge, or restored data is collected at once.
    queries: { gcTime: WEEK },
  },
})

// IndexedDB, not localStorage: asynchronous, so a large cache never blocks the page.
export const persister = createAsyncStoragePersister({
  key: 'fmroom:query-cache',
  storage: {
    getItem: (key) => get<string>(key),
    setItem: (key, value) => set(key, value),
    removeItem: (key) => del(key),
  },
  // A channel's messages are kept on the device as its newest page only: reopening paints the
  // newest 50 at once, and the stored cache stays small however far back someone scrolled (M2).
  serialize: (client) => JSON.stringify(keepNewestPages(client)),
})

type Persisted = Parameters<NonNullable<Parameters<typeof createAsyncStoragePersister>[0]['serialize']>>[0]

/** Queries never written to the device. */
const NEVER_STORED = new Set(['files', 'search'])

/**
 * Every `['messages', channelId]` infinite query cut to its first (newest) page; file addresses
 * (`['files', …]`, M6) left out entirely: they expire, and must never be written to the device;
 * search results (`['search', …]`, O5) too: a moment's answer, asked again when typed again.
 */
export function keepNewestPages(client: Persisted): Persisted {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.filter((query) => !NEVER_STORED.has(String(query.queryKey[0]))).map((query) => {
        const data = query.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined
        if (query.queryKey[0] !== 'messages' || !data?.pages || !data.pageParams) return query
        return { ...query, state: { ...query.state, data: { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) } } }
      }),
    },
  }
}

export const persistOptions = { persister, maxAge: WEEK, buster: CACHE_VERSION }

/**
 * Called once the device's copy is back in memory. That copy can be older than what the screen
 * showed before closing (it is written about once a second), and the world may have moved while
 * the app was closed: every query asks again, once. Shown at once, refreshed quietly. Without
 * this, a query with a `staleTime` restored within that time would never ask (found in C3).
 */
export function afterRestore(): Promise<void> {
  return queryClient.invalidateQueries(undefined, { cancelRefetch: false })
}

/** Empties everything this device keeps about the signed-in person, and ends its pushes (O4). */
export async function clearLocalData(): Promise<void> {
  void unsubscribeDevice()
  queryClient.clear()
  clearLastChannel()
  clearDrafts()
  await persister.removeClient()
}

// --- Whose cache is it? ---

const OWNER_KEY = 'fmroom:cache-owner'

export type OwnerDecision = { clear: boolean; owner: string | null }

/**
 * Decides what an Auth event means for the cache.
 * A missing session is NOT a sign-out: offline with an expired token, Supabase reports
 * `INITIAL_SESSION` with no session although the person is still signed in. Clearing then
 * would erase their cache exactly when they need it. Only an explicit `SIGNED_OUT`
 * (also sent when a refresh is refused for good) or a different person clears it.
 */
export function decideOwner(
  owner: string | null,
  event: AuthChangeEvent,
  userId: string | null,
): OwnerDecision {
  if (event === 'SIGNED_OUT') return { clear: true, owner: null }
  if (!userId) return { clear: false, owner }
  if (owner === null || owner === userId) return { clear: false, owner: userId }
  return { clear: true, owner: userId }
}

function readOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

function writeOwner(owner: string | null): void {
  try {
    if (owner) localStorage.setItem(OWNER_KEY, owner)
    else localStorage.removeItem(OWNER_KEY)
  } catch {
    // Without storage the cache is not persisted either.
  }
}

/** Keeps the cache tied to one person. Call once, at start. */
export function watchCacheOwner(client: SupabaseClient): () => void {
  const { data } = client.auth.onAuthStateChange((event, session) => {
    const decision = decideOwner(readOwner(), event, session?.user.id ?? null)
    // Not awaited: Supabase warns against awaiting inside this callback.
    if (decision.clear) void clearLocalData()
    writeOwner(decision.owner)
  })
  return () => data.subscription.unsubscribe()
}
