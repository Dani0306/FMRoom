// update-member (032): an active company admin resets a person's password or renames them.
// - reset_password: the shared default password again, then reset_person(): `invited` (reads
//   nothing), the new hash remembered, sessions and devices gone, open tabs told. Not oneself
//   (Settings has "Change password"); the last active admin is refused by the database.
// - rename: the sign-in address first (Auth), then the username (the profile); A1's trigger
//   copies the address into the profile. If the second step fails, the first is undone.
// The caller's role is read from `profiles` by their id. Logs nothing about people or passwords.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'
import { signInAddress, USERNAME } from '../_shared/accounts.ts'

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset_password'), user_id: z.uuid() }),
  z.object({ action: z.literal('rename'), user_id: z.uuid(), username: z.string().trim().toLowerCase().regex(USERNAME) }),
])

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
    const body = parsed.data

    const { data: target } = await ctx.supabaseAdmin
      .from('profiles')
      .select('username, status, role')
      .eq('id', body.user_id)
      .maybeSingle()
    if (!target) return json(404, { error: 'not_found' })
    if (target.status === 'removed') return json(409, { error: 'removed' })

    if (body.action === 'reset_password') {
      if (body.user_id === callerId) return json(400, { error: 'self' })
      const password = Deno.env.get('DEFAULT_PASSWORD')
      if (!password) return json(500, { error: 'not_configured' })

      // Checked before the password changes, so a refused reset leaves the account as it was.
      if (target.status === 'active' && target.role === 'admin') {
        const { count } = await ctx.supabaseAdmin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin')
          .eq('status', 'active')
        if ((count ?? 0) <= 1) return json(409, { error: 'last_admin' })
      }

      const { error: passwordError } = await ctx.supabaseAdmin.auth.admin.updateUserById(body.user_id, { password })
      if (passwordError) return json(502, { error: 'reset_failed' })
      const { error: resetError } = await ctx.supabaseAdmin.rpc('reset_person', { p_user_id: body.user_id })
      if (resetError) {
        if (resetError.hint === 'last_admin') return json(409, { error: 'last_admin' })
        return json(500, { error: 'reset_failed' })
      }
      return json(200, { status: 'reset' })
    }

    // rename
    if (body.username === target.username) return json(200, { status: 'renamed' })
    const { data: taken } = await ctx.supabaseAdmin.from('profiles').select('id').eq('username', body.username).maybeSingle()
    if (taken) return json(409, { error: 'taken' })

    const { error: addressError } = await ctx.supabaseAdmin.auth.admin.updateUserById(body.user_id, {
      email: signInAddress(body.username),
      email_confirm: true,
    })
    if (addressError) return addressError.code === 'email_exists' ? json(409, { error: 'taken' }) : json(502, { error: 'rename_failed' })

    const { error: nameError } = await ctx.supabaseAdmin.from('profiles').update({ username: body.username }).eq('id', body.user_id)
    if (nameError) {
      if (target.username) {
        await ctx.supabaseAdmin.auth.admin.updateUserById(body.user_id, { email: signInAddress(target.username), email_confirm: true })
      }
      return nameError.code === '23505' ? json(409, { error: 'taken' }) : json(500, { error: 'rename_failed' })
    }
    return json(200, { status: 'renamed' })
  }),
}
