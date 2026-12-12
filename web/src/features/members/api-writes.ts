import { FunctionsFetchError, FunctionsHttpError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'
import { avatars, MY_PROFILE_COLUMNS, type CompanyRole, type MyProfile, type ProfileLocale } from './api.ts'

export type { CompanyRole }

// Members writes: each happens after a press, so this file loads with the page that makes it
// (Settings, Admin), never with the app shell.

type ProfileRow = Database['public']['Tables']['profiles']['Row']

// --- Accounts (032): an admin creates people, resets passwords and renames, through functions
// that hold the secret key. No email is ever sent.

export type AccountErrorKind = 'taken' | 'removed' | 'self' | 'last_admin' | 'not_admin' | 'not_found' | 'invalid' | 'network' | 'unknown'

export class AccountActionFailed extends Error {
  readonly kind: AccountErrorKind
  constructor(kind: AccountErrorKind) {
    super(`Account action failed: ${kind}`)
    this.kind = kind
  }
}

const ACCOUNT_ERRORS: readonly string[] = ['taken', 'removed', 'self', 'last_admin', 'not_admin', 'not_found']

async function callAccounts(name: 'create-member' | 'update-member', body: Record<string, string>): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (!error) return data
  if (error instanceof FunctionsFetchError) throw new AccountActionFailed('network')
  if (error instanceof FunctionsHttpError) {
    const answer = (await error.context.json().catch(() => ({}))) as { error?: string }
    if (answer.error && ACCOUNT_ERRORS.includes(answer.error)) throw new AccountActionFailed(answer.error as AccountErrorKind)
    if (answer.error === 'invalid_body') throw new AccountActionFailed('invalid')
  }
  throw new AccountActionFailed('unknown')
}

/** Creates a person who signs in with this username and the shared default password, once. */
/** Resolves with the new person's id (the function's answer), so their areas can follow (036). */
export async function createMember(values: { username: string; displayName: string; role: CompanyRole }): Promise<string> {
  const answer = (await callAccounts('create-member', { username: values.username, display_name: values.displayName, role: values.role })) as { id?: unknown } | null
  if (typeof answer?.id !== 'string') throw new AccountActionFailed('unknown')
  return answer.id
}

/** Puts the default password back: the person chooses a new one at their next sign-in. */
export const resetPassword = (userId: string) => callAccounts('update-member', { action: 'reset_password', user_id: userId })

/** Changes the username, which is also what the person signs in with. */
export const renameMember = (userId: string, username: string) =>
  callAccounts('update-member', { action: 'rename', user_id: userId, username })

/** Whether a username has the right form and nobody has it, a removed person included. */
export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', { p_username: username })
  if (error) throw error
  return data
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

async function updateMine(id: string, changes: Partial<Pick<ProfileRow, 'display_name' | 'avatar_path' | 'locale'>>) {
  const { data, error } = await supabase.from('profiles').update(changes).eq('id', id).select(MY_PROFILE_COLUMNS).single()
  if (error) throw new ProfileFailed(profileErrorKind(error))
  return data
}

/** Saves the display name. The username is an admin's to set (032). */
export function updateProfile(id: string, values: { displayName: string }): Promise<MyProfile> {
  return updateMine(id, { display_name: values.displayName })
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

export type AdminErrorKind = 'last_admin' | 'founder' | 'self' | 'not_admin' | 'not_found' | 'network' | 'unknown'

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
  if (error.hint === 'founder') throw new AdminActionFailed('founder')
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
    if (body.error === 'last_admin' || body.error === 'founder' || body.error === 'self' || body.error === 'not_admin' || body.error === 'not_found') {
      throw new AdminActionFailed(body.error)
    }
  }
  throw new AdminActionFailed('unknown')
}

// --- Areas (036): plain table writes; the policies let only an active company admin through.

export type AreaErrorKind = 'taken' | 'invalid' | 'not_admin' | 'network' | 'unknown'

export class AreaActionFailed extends Error {
  readonly kind: AreaErrorKind
  constructor(kind: AreaErrorKind) {
    super(`Area action failed: ${kind}`)
    this.kind = kind
  }
}

function areaError(error: { code?: string; message?: string }): AreaActionFailed {
  if (error.code === '23505') return new AreaActionFailed('taken')
  if (error.code === '23514') return new AreaActionFailed('invalid')
  if (error.code === '42501') return new AreaActionFailed('not_admin')
  if (isAuthRetryableFetchError(error) || error.message?.includes('Failed to fetch')) return new AreaActionFailed('network')
  return new AreaActionFailed('unknown')
}

export async function createArea(name: string): Promise<void> {
  const { error } = await supabase.from('areas').insert({ name })
  if (error) throw areaError(error)
}

export async function renameArea(id: string, name: string): Promise<void> {
  // A refused update matches nothing and raises nothing: ask for the row back to know.
  const { data, error } = await supabase.from('areas').update({ name }).eq('id', id).select('id')
  if (error) throw areaError(error)
  if (data.length === 0) throw new AreaActionFailed('not_admin')
}

export async function deleteArea(id: string): Promise<void> {
  const { data, error } = await supabase.from('areas').delete().eq('id', id).select('id')
  if (error) throw areaError(error)
  if (data.length === 0) throw new AreaActionFailed('not_admin')
}

/** Puts a person in exactly these areas: what was ticked is added, what was unticked removed. */
export async function setPersonAreas(personId: string, from: string[], to: string[]): Promise<void> {
  const added = to.filter((id) => !from.includes(id))
  const removed = from.filter((id) => !to.includes(id))
  if (removed.length > 0) {
    const { error } = await supabase.from('profile_areas').delete().eq('profile_id', personId).in('area_id', removed)
    if (error) throw areaError(error)
  }
  if (added.length > 0) {
    const { error } = await supabase.from('profile_areas').insert(added.map((area_id) => ({ profile_id: personId, area_id })))
    if (error) throw areaError(error)
  }
}
