import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// Reads: what the app shell needs on every page. Writes, which happen only after a press, are in
// api-writes.ts, so they load with the pages that make them. These two are the members files
// that talk to Supabase.

type ProfileRow = Database['public']['Tables']['profiles']['Row']

export type MyProfile = Pick<ProfileRow, 'id' | 'email' | 'username' | 'display_name' | 'avatar_path' | 'role' | 'status' | 'locale' | 'founder'>
/** What everyone sees of a person: the directory, and the `directory` topic's payload. */
export type DirectoryProfile = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'avatar_path' | 'role' | 'status'>
export type ProfileLocale = Database['public']['Enums']['profile_locale']
export type ProfileStatus = Database['public']['Enums']['profile_status']
/** One of FMR's areas (036). Its name is data, written by an admin. */
export type Area = { id: string; name: string }
/** A person in the directory: the public fields and their areas, by name (036). */
export type DirectoryPerson = DirectoryProfile & { areas: Area[] }
/** What a company admin sees of each person on /admin: the directory plus the email. */
export type Person = Pick<ProfileRow, 'id' | 'email' | 'username' | 'display_name' | 'avatar_path' | 'role' | 'status' | 'founder'> & { areas: Area[] }

export const MY_PROFILE_COLUMNS = 'id, email, username, display_name, avatar_path, role, status, locale, founder'
// Each person's areas come in the same request, through profile_areas' foreign keys (036).
const DIRECTORY_COLUMNS = 'id, username, display_name, avatar_path, role, status, profile_areas(areas(id, name))'
const PEOPLE_COLUMNS = 'id, email, username, display_name, avatar_path, role, status, founder, profile_areas(areas(id, name))'
export type CompanyRole = Database['public']['Enums']['company_role']

export class SignedOut extends Error {
  constructor() {
    super('No session')
  }
}

/**
 * My own profile, or null when I cannot read it (invited, removed). With no session at all it
 * throws instead: a tab that is signing out can still ask for a moment, and a `null` cached
 * then would be taken, after the next sign-in, as "not active" (found in C3).
 */
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data: auth } = await supabase.auth.getSession()
  const id = auth.session?.user.id
  if (!id) throw new SignedOut()
  const { data, error } = await supabase
    .from('profiles')
    .select(MY_PROFILE_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

// --- The directory and my own profile (A5) ---

/** Everyone the signed-in person can see. One request; the cache and the `directory` topic keep it. */
export async function getDirectory(): Promise<DirectoryPerson[]> {
  const { data, error } = await supabase.from('profiles').select(DIRECTORY_COLUMNS).order('display_name')
  if (error) throw error
  return data.map(({ profile_areas, ...person }) => ({ ...person, areas: areasOf(profile_areas) }))
}

/** The embedded rows as a list of areas, by name. */
export function areasOf(rows: { areas: Area | null }[]): Area[] {
  return rows
    .flatMap((row) => (row.areas ? [row.areas] : []))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
}

/** Every area, by name: only /admin asks (everyone else meets areas through the directory). */
export async function getAreas(): Promise<Area[]> {
  const { data, error } = await supabase.from('areas').select('id, name')
  if (error) throw error
  return areasOf(data.map((area) => ({ areas: area })))
}

export const avatars = () => supabase.storage.from('avatars')

/** The public address of a stored picture. Computed on the device, no request. */
export function avatarUrl(path: string | null): string | null {
  return path ? avatars().getPublicUrl(path).data.publicUrl : null
}

/** Everyone, with their email, for /admin. Any active person may read it (A1); only /admin asks. */
export async function getPeople(): Promise<Person[]> {
  const { data, error } = await supabase.from('profiles').select(PEOPLE_COLUMNS)
  if (error) throw error
  return data.map(({ profile_areas, ...person }) => ({ ...person, areas: areasOf(profile_areas) }))
}
