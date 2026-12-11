import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { listen, onResync } from '@/lib/realtime.ts'
import {
  avatarUrl,
  getAreas,
  getDirectory,
  getMyProfile,
  getPeople,
  type Area,
  type DirectoryPerson,
  type DirectoryProfile,
  type MyProfile,
  type Person,
  type ProfileLocale,
} from './api.ts'

export type { Area, DirectoryPerson, DirectoryProfile, MyProfile, Person, ProfileLocale }
export { avatarUrl }
export { areaLine } from './areas.ts'

// Fresh for 30 s, like the sidebar: the focus event of an open must not ask twice.
export const myProfileQuery = queryOptions({ queryKey: ['members', 'me'], queryFn: getMyProfile, staleTime: 30_000 })

// Painted from the cache, refreshed quietly when the app opens and when the tab returns; the
// `directory` topic and the refetch after a reconnect keep it current in between.
export const directoryQuery = queryOptions({ queryKey: ['members', 'directory'], queryFn: getDirectory, staleTime: 30_000 })

/** Everyone with their email, for /admin only. */
export const peopleQuery = queryOptions({ queryKey: ['members', 'people'], queryFn: getPeople })
/** Every area (036), for /admin. */
export const areasQuery = queryOptions({ queryKey: ['members', 'areas'], queryFn: getAreas })

export function useAreas() {
  return useQuery(areasQuery)
}

export function usePeople() {
  return useQuery(peopleQuery)
}

export function useMyProfile() {
  return useQuery(myProfileQuery)
}

export function useDirectory(options: { enabled?: boolean } = {}) {
  return useQuery({ ...directoryQuery, enabled: options.enabled ?? true })
}

/** Writes one person's new public fields into the directory, the admin's people list, and my profile if it is me. */
export function applyProfileChange(client: QueryClient, change: DirectoryProfile) {
  client.setQueryData<DirectoryPerson[]>(directoryQuery.queryKey, (list) => {
    if (!list) return list
    const at = list.findIndex((person) => person.id === change.id)
    // A new person has no area yet; `areas_changed` brings any (036).
    if (at === -1) return [...list, { ...change, areas: [] }]
    const next = list.slice()
    next[at] = { ...list[at]!, ...change }
    return next
  })
  client.setQueryData<Person[]>(peopleQuery.queryKey, (list) =>
    list?.map((person) => (person.id === change.id ? { ...person, ...pickPublic(change) } : person)),
  )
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
  // Areas (036): no payload, so the directory, the people list and the areas are read again.
  const stopAreas = listen('directory', 'areas_changed', () => {
    void client.invalidateQueries({ queryKey: ['members'] })
  })
  const stopResync = onResync(() => {
    void client.invalidateQueries({ queryKey: ['members'] })
  })
  return () => {
    stopListening()
    stopAreas()
    stopResync()
  }
}
