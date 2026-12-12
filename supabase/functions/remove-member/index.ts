// remove-member (A6): an active company admin removes a person from FMRoom.
// The caller's role is read from `profiles` by their id, never from the token's metadata.
// 1. remove_person(): status `removed` (every policy reads it), sessions deleted, access_revoked
//    sent, in one transaction. 2. A ban in Auth, so they cannot sign in again.
// Safe to call again for someone already removed (it redoes both). Logs nothing about people.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'

const Body = z.object({ user_id: z.uuid() })
const FOREVER = '876000h' // 100 years: the Auth API's way to say "never again"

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
    const target = parsed.data.user_id
    if (target === callerId) return json(400, { error: 'self' })

    const { error: removeError } = await ctx.supabaseAdmin.rpc('remove_person', { p_user_id: target })
    if (removeError) {
      if (removeError.hint === 'last_admin') return json(409, { error: 'last_admin' })
      // The first company admin is never removed (A8).
      if (removeError.hint === 'founder') return json(409, { error: 'founder' })
      if (removeError.hint === 'not_found') return json(404, { error: 'not_found' })
      return json(500, { error: 'remove_failed' })
    }

    const { error: banError } = await ctx.supabaseAdmin.auth.admin.updateUserById(target, { ban_duration: FOREVER })
    // Access is already cut (step 1); pressing Remove again finishes the ban.
    if (banError) return json(502, { error: 'ban_failed' })

    return json(200, { status: 'removed' })
  }),
}
