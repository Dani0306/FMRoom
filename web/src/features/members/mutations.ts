import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  AvatarFailed,
  InviteFailed,
  inviteMember,
  ProfileFailed,
  removeAvatar,
  saveLocale,
  updateProfile,
  uploadAvatar,
  type CompanyRole,
} from './api-writes.ts'
import type { MyProfile } from './api.ts'
import { applyProfileChange, myProfileQuery, pickPublic, type ProfileLocale } from './queries.ts'

// The members mutations. Kept apart from queries.ts so that the app shell, which reads the
// directory on every page, does not carry the writes made only from Settings and Admin.

export { AvatarFailed, InviteFailed, ProfileFailed }
export type { InviteErrorKind, InviteResult, ProfileErrorKind } from './api-writes.ts'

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
    mutationFn: ({ id, ...values }: { id: string; displayName: string; username: string }) => updateProfile(id, values),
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

export function useInviteMember() {
  return useMutation({
    mutationFn: ({ email, role }: { email: string; role: CompanyRole }) => inviteMember(email, role),
    // Run or fail now: an invitation paused offline and sent hours later would surprise everyone.
    networkMode: 'always',
  })
}
