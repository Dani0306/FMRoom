import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only members file that talks to Supabase.

export type MyProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'email' | 'username' | 'display_name' | 'role' | 'status' | 'locale'
>
export type CompanyRole = Database['public']['Enums']['company_role']

/** The signed-in person's own profile, or null when they cannot read it (invited, removed). */
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data: auth } = await supabase.auth.getSession()
  const id = auth.session?.user.id
  if (!id) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, username, display_name, role, status, locale')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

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
