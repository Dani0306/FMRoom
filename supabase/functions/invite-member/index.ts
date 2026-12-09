// invite-member (A3): an active company admin invites someone by email.
// The caller's role is read from `profiles` by their id, never from the token's metadata.
// Logs nothing about the invited person.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'

const Body = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: z.enum(['admin', 'member']),
})

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const callerId = ctx.userClaims?.id
    if (!callerId) return json(401, { error: 'not_signed_in' })

    // Only an active company admin invites. Filtered by the caller's own id.
    const { data: caller } = await ctx.supabaseAdmin
      .from('profiles')
      .select('role, status')
      .eq('id', callerId)
      .maybeSingle()
    if (!caller || caller.status !== 'active' || caller.role !== 'admin') return json(403, { error: 'not_admin' })

    const parsed = Body.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json(400, { error: 'invalid_body' })
    const { email, role } = parsed.data

    const { data: existing } = await ctx.supabaseAdmin
      .from('profiles')
      .select('id, status')
      .eq('email', email)
      .maybeSingle()
    if (existing?.status === 'active') return json(409, { error: 'already_member' })
    if (existing?.status === 'removed') return json(409, { error: 'removed' })

    // New person, or still invited: (re)send the invitation. The A1 trigger creates the profile.
    const { data: invited, error } = await ctx.supabaseAdmin.auth.admin.inviteUserByEmail(email)
    if (error || !invited.user) return json(502, { error: 'invite_failed' })

    const { error: roleError } = await ctx.supabaseAdmin
      .from('profiles')
      .update({ role })
      .eq('id', invited.user.id)
      .eq('status', 'invited')
    if (roleError) return json(500, { error: 'role_not_set' })

    return json(200, { status: existing ? 'sent_again' : 'invited' })
  }),
}
