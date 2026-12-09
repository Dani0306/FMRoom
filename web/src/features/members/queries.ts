import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { listen, onResync } from '@/lib/realtime.ts'
import { avatarUrl, getDirectory, getMyProfile, type DirectoryProfile, type MyProfile, type ProfileLocale } from './api.ts'

export type { DirectoryProfile, MyProfile, ProfileLocale }
export { avatarUrl }

export const myProfileQuery = queryOptions({ queryKey: ['members', 'me'], queryFn: getMyProfile })

// Painted from the cache, refreshed quietly when the app opens and when the tab returns; the
// `directory` topic and the refetch after a reconnect keep it current in between.
export const directoryQuery = queryOptions({ queryKey: ['members', 'directory'], queryFn: getDirectory })

export function useMyProfile() {
  return useQuery(myProfileQuery)
}

export function useDirectory(options: { enabled?: boolean } = {}) {
  return useQuery({ ...directoryQuery, enabled: options.enabled ?? true })
}

/** Writes one person's new public fields into the directory, and into my profile if it is me. */
export function applyProfileChange(client: QueryClient, change: DirectoryProfile) {
  client.setQueryData<DirectoryProfile[]>(directoryQuery.queryKey, (list) => {
    if (!list) return list
    const at = list.findIndex((person) => person.id === change.id)
    if (at === -1) return [...list, change]
    const next = list.slice()
    next[at] = { ...list[at]!, ...change }
    return next
  })
  client.setQueryData<MyProfile | null>(myProfileQuery.queryKey, (me) =>
    me && me.id === change.id ? { ...me, ...pickPublic(change) } : me,
  )
}

export function pickPublic({ id, username, display_name, avatar_path, role, status }: DirectoryProfile): DirectoryProfile {
  return { id, username, display_name, avatar_path, role, status }
}

function isProfileChange(value: unknown): value is DirectoryProfile {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string'
}

/** Registers the directory's live updates and its refetch after a reconnect. Returns a stop. */
export function startMembersLive(client: QueryClient): () => void {
  const stopListening = listen('directory', 'profile_changed', (payload) => {
    if (isProfileChange(payload)) applyProfileChange(client, pickPublic(payload))
  })
  const stopResync = onResync(() => {
    void client.invalidateQueries({ queryKey: ['members'] })
  })
  return () => {
    stopListening()
    stopResync()
  }
}
