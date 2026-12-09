import { FunctionsFetchError, FunctionsHttpError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'
import { avatars, MY_PROFILE_COLUMNS, type CompanyRole, type MyProfile, type ProfileLocale } from './api.ts'

export type { CompanyRole }

// Members writes: each happens after a press, so this file loads with the page that makes it
// (Settings, Admin), never with the app shell.

type ProfileRow = Database['public']['Tables']['profiles']['Row']

export type InviteResult = 'invited' | 'sent_again'
export type InviteErrorKind = 'already_member' | 'removed' | 'not_admin' | 'invalid' | 'network' | 'unknown'

export class InviteFailed extends Error {
  readonly kind: InviteErrorKind
  constructor(kind: InviteErrorKind) {
    super(`Invite failed: ${kind}`)
    this.kind = kind
  }
}

/** Asks the invite-member Edge Function to invite (or invite again) this email. */
export async function inviteMember(email: string, role: CompanyRole): Promise<InviteResult> {
  const { data, error } = await supabase.functions.invoke<{ status: InviteResult }>('invite-member', {
    body: { email, role },
  })
  if (!error && data) return data.status
  if (error instanceof FunctionsFetchError) throw new InviteFailed('network')
  if (error instanceof FunctionsHttpError) {
    const body = (await error.context.json().catch(() => ({}))) as { error?: string }
    if (body.error === 'already_member' || body.error === 'removed' || body.error === 'not_admin') {
      throw new InviteFailed(body.error)
    }
    if (body.error === 'invalid_body') throw new InviteFailed('invalid')
  }
  throw new InviteFailed('unknown')
}

export type ProfileErrorKind = 'taken' | 'invalid' | 'network' | 'unknown'

export class ProfileFailed extends Error {
  readonly kind: ProfileErrorKind
  constructor(kind: ProfileErrorKind) {
    super(`Profile change failed: ${kind}`)
    this.kind = kind
  }
}

export function profileErrorKind(error: unknown): ProfileErrorKind {
  if (isAuthRetryableFetchError(error) || error instanceof TypeError) return 'network'
  const code = (error as { code?: string } | null)?.code
  if (code === '23505') return 'taken'
  if (code === '23514' || code === '22001') return 'invalid'
  // supabase-js reports a request that never reached the server with an empty code.
  if ((error as { message?: string } | null)?.message?.includes('Failed to fetch')) return 'network'
  return 'unknown'
}

async function updateMine(id: string, changes: Partial<Pick<ProfileRow, 'username' | 'display_name' | 'avatar_path' | 'locale'>>) {
  const { data, error } = await supabase.from('profiles').update(changes).eq('id', id).select(MY_PROFILE_COLUMNS).single()
  if (error) throw new ProfileFailed(profileErrorKind(error))
  return data
}

/** Saves the name and username together. */
export function updateProfile(id: string, values: { displayName: string; username: string }): Promise<MyProfile> {
  return updateMine(id, { display_name: values.displayName, username: values.username })
}

/** Keeps the language in the profile, so it follows the person to every device. */
export function saveLocale(id: string, locale: ProfileLocale): Promise<MyProfile> {
  return updateMine(id, { locale })
}

export type AvatarErrorKind = 'unreadable' | 'network' | 'unknown'

export class AvatarFailed extends Error {
  readonly kind: AvatarErrorKind
  constructor(kind: AvatarErrorKind) {
    super(`Picture change failed: ${kind}`)
    this.kind = kind
  }
}

/**
 * Stores a processed picture under a new name, points the profile at it, then removes the old
 * file. A new name every time: nothing is overwritten, so the CDN can keep each file for a year.
 */
export async function uploadAvatar(
  id: string,
  picture: { blob: Blob; extension: 'webp' | 'jpg' },
  previousPath: string | null,
): Promise<MyProfile> {
  const path = `${id}/${crypto.randomUUID()}.${picture.extension}`
  const { error } = await avatars().upload(path, picture.blob, {
    contentType: picture.extension === 'webp' ? 'image/webp' : 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  })
  if (error) throw new AvatarFailed(error.message.includes('Failed to fetch') ? 'network' : 'unknown')
  let profile: MyProfile
  try {
    profile = await updateMine(id, { avatar_path: path })
  } catch (failure) {
    await avatars().remove([path])
    throw new AvatarFailed(failure instanceof ProfileFailed && failure.kind === 'network' ? 'network' : 'unknown')
  }
  if (previousPath) await avatars().remove([previousPath])
  return profile
}

/** Takes the picture off the profile and removes its file. */
export async function removeAvatar(id: string, path: string): Promise<MyProfile> {
  let profile: MyProfile
  try {
    profile = await updateMine(id, { avatar_path: null })
  } catch (failure) {
    throw new AvatarFailed(failure instanceof ProfileFailed && failure.kind === 'network' ? 'network' : 'unknown')
  }
  await avatars().remove([path])
  return profile
}

// --- Company admin (A6) ---

export type AdminErrorKind = 'last_admin' | 'self' | 'not_admin' | 'not_found' | 'network' | 'unknown'

export class AdminActionFailed extends Error {
  readonly kind: AdminErrorKind
  constructor(kind: AdminErrorKind) {
    super(`Admin action failed: ${kind}`)
    this.kind = kind
  }
}

/** Makes someone admin or member. The database checks that I am an admin and keeps one admin. */
export async function setCompanyRole(userId: string, role: CompanyRole): Promise<void> {
  const { error } = await supabase.rpc('set_company_role', { p_user_id: userId, p_role: role })
  if (!error) return
  if (error.hint === 'last_admin') throw new AdminActionFailed('last_admin')
  if (error.hint === 'not_found') throw new AdminActionFailed('not_found')
  if (error.code === '42501') throw new AdminActionFailed('not_admin')
  if (error.message.includes('Failed to fetch')) throw new AdminActionFailed('network')
  throw new AdminActionFailed('unknown')
}

/** Removes someone from FMRoom through the remove-member function (it holds the secret key). */
export async function removeMember(userId: string): Promise<void> {
  const { error } = await supabase.functions.invoke('remove-member', { body: { user_id: userId } })
  if (!error) return
  if (error instanceof FunctionsFetchError) throw new AdminActionFailed('network')
  if (error instanceof FunctionsHttpError) {
    const body = (await error.context.json().catch(() => ({}))) as { error?: string }
    if (body.error === 'last_admin' || body.error === 'self' || body.error === 'not_admin' || body.error === 'not_found') {
      throw new AdminActionFailed(body.error)
    }
  }
  throw new AdminActionFailed('unknown')
}
