import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  AccountActionFailed,
  AdminActionFailed,
  AreaActionFailed,
  AvatarFailed,
  createArea,
  createMember,
  deleteArea,
  renameArea,
  setPersonAreas,
  ProfileFailed,
  renameMember,
  resetPassword,
  removeAvatar,
  removeMember,
  setCompanyRole,
  saveLocale,
  updateProfile,
  uploadAvatar,
  type CompanyRole,
} from './api-writes.ts'
import type { MyProfile } from './api.ts'
import { applyProfileChange, myProfileQuery, peopleQuery, pickPublic, type ProfileLocale } from './queries.ts'

// The members mutations. Kept apart from queries.ts so that the app shell, which reads the
// directory on every page, does not carry the writes made only from Settings and Admin.

export { AccountActionFailed, AdminActionFailed, AreaActionFailed, AvatarFailed, ProfileFailed }
export { isUsernameAvailable } from './api-writes.ts'
export type { AccountErrorKind, AdminErrorKind, AreaErrorKind, ProfileErrorKind } from './api-writes.ts'

/** My own changes go into both caches at once, without waiting for the live event. */
function saveMine(client: QueryClient, profile: MyProfile) {
  client.setQueryData(myProfileQuery.queryKey, profile)
  applyProfileChange(client, pickPublic(profile))
}

// Profile changes run or fail now (networkMode 'always'): a change paused offline would be
// shown as saved while it is not.

export function useUpdateProfile() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...values }: { id: string; displayName: string }) => updateProfile(id, values),
    networkMode: 'always',
    onSuccess: (profile) => saveMine(client, profile),
  })
}

export function useSaveLocale() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, locale }: { id: string; locale: ProfileLocale }) => saveLocale(id, locale),
    networkMode: 'always',
    // At once in the cache, so the language the profile holds and the screen agree.
    onMutate: ({ locale }) => {
      const before = client.getQueryData<MyProfile | null>(myProfileQuery.queryKey)
      if (before) client.setQueryData(myProfileQuery.queryKey, { ...before, locale })
      return { before }
    },
    onError: (_error, _values, context) => {
      if (context?.before) client.setQueryData(myProfileQuery.queryKey, context.before)
    },
    onSuccess: (profile) => saveMine(client, profile),
  })
}

export function useChangeAvatar() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, file, previousPath }: { id: string; file: File; previousPath: string | null }) => {
      // The picture code loads only when a picture is chosen.
      const { makeAvatar } = await import('./avatar-image.ts')
      const picture = await makeAvatar(file).catch(() => {
        throw new AvatarFailed('unreadable')
      })
      return uploadAvatar(id, picture, previousPath)
    },
    networkMode: 'always',
    onSuccess: (profile) => saveMine(client, profile),
  })
}

export function useRemoveAvatar() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, path }: { id: string; path: string }) => removeAvatar(id, path),
    networkMode: 'always',
    onSuccess: (profile) => saveMine(client, profile),
  })
}

// Account changes (032) run or fail now: a person created or reset hours later, when the
// connection returned, would surprise everyone. Each changes rows the list shows: ask again.

export function useCreateMember() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: createMember,
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: peopleQuery.queryKey }),
  })
}

export function useResetPassword() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string }) => resetPassword(id),
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: peopleQuery.queryKey }),
  })
}

export function useRenameMember() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, username }: { id: string; username: string }) => renameMember(id, username),
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: ['members'] }),
  })
}

// Admin changes also run or fail now. Their result reaches every open app through the
// `directory` topic; the list here is asked again too, in case that event is missed.

export function useSetCompanyRole() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: CompanyRole }) => setCompanyRole(id, role),
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: peopleQuery.queryKey }),
  })
}

export function useRemoveMember() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string }) => removeMember(id),
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: ['members'] }),
  })
}

// --- Areas (036). Every change also sends `areas_changed`, which refreshes every open app; the
// admin's own lists are refreshed here at once.

function useAreaMutation<T>(write: (values: T) => Promise<void>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: write,
    networkMode: 'always',
    onSettled: () => client.invalidateQueries({ queryKey: ['members'] }),
  })
}

export const useCreateArea = () => useAreaMutation(({ name }: { name: string }) => createArea(name))
export const useRenameArea = () => useAreaMutation(({ id, name }: { id: string; name: string }) => renameArea(id, name))
export const useDeleteArea = () => useAreaMutation(({ id }: { id: string }) => deleteArea(id))
export const useSetPersonAreas = () =>
  useAreaMutation(({ personId, from, to }: { personId: string; from: string[]; to: string[] }) => setPersonAreas(personId, from, to))
