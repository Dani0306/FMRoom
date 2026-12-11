// create-member (032, was A3's invite-member): an active company admin creates a person with a
// username, a name and a role. Auth makes the account, confirmed, with the shared default
// password and no email; prepare_person() fills the profile and remembers that password's hash,
// so the person stays `invited` (reading nothing) until they choose their own.
// The caller's role is read from `profiles` by their id, never from the token's metadata.
// Logs nothing about the person, and never the password.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'
import { signInAddress, USERNAME } from '../_shared/accounts.ts'

const Body = z.object({
  username: z.string().trim().toLowerCase().regex(USERNAME),
  display_name: z.string().trim().min(1).max(60),
  role: z.enum(['admin', 'member']),
})

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const callerId = ctx.userClaims?.id
    if (!callerId) return json(401, { error: 'not_signed_in' })

    const { data: caller } = await ctx.supabaseAdmin
      .from('profiles')
      .select('role, status')
      .eq('id', callerId)
      .maybeSingle()
    if (!caller || caller.status !== 'active' || caller.role !== 'admin') return json(403, { error: 'not_admin' })

    const parsed = Body.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json(400, { error: 'invalid_body' })
    const { username, display_name, role } = parsed.data

    // Before anything is made: a missing secret must not leave a half-made account.
    const password = Deno.env.get('DEFAULT_PASSWORD')
    if (!password) return json(500, { error: 'not_configured' })

    // Taken by anyone, a removed person included: a username is never reused.
    const { data: existing } = await ctx.supabaseAdmin.from('profiles').select('id').eq('username', username).maybeSingle()
    if (existing) return json(409, { error: 'taken' })

    const { data: made, error } = await ctx.supabaseAdmin.auth.admin.createUser({
      email: signInAddress(username),
      password,
      email_confirm: true,
    })
    if (error || !made.user) {
      // The address is the username's: Auth already having it means the name is taken.
      return error?.code === 'email_exists' ? json(409, { error: 'taken' }) : json(502, { error: 'create_failed' })
    }

    const { error: prepareError } = await ctx.supabaseAdmin.rpc('prepare_person', {
      p_user_id: made.user.id,
      p_username: username,
      p_display_name: display_name,
      p_role: role,
    })
    if (prepareError) {
      // Undo: an account with no profile filled in would be a sign-in nobody manages.
      await ctx.supabaseAdmin.auth.admin.deleteUser(made.user.id)
      return prepareError.code === '23505' ? json(409, { error: 'taken' }) : json(500, { error: 'prepare_failed' })
    }

    return json(200, { id: made.user.id })
  }),
}
