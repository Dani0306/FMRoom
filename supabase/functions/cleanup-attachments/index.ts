// cleanup-attachments (M6): removes files the database decided should go, through the Storage API
// (a SQL delete would leave the bytes behind): a deleted message's folder, or the daily sweep of
// uploads never sent. Called only by the database (pg_net), with a one-time request id and no key:
// the request is claimed once through claim_cleanup(), which only the secret key may run, so a
// caller without a pending request removes nothing. Logs no file names.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'

const Body = z.object({ request: z.uuid() })
const Claim = z.object({ found: z.boolean(), names: z.array(z.string()) })
const BATCH = 1000 // the Storage API's limit per remove()

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const parsed = Body.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json(404, { error: 'no_request' })

    const { data, error } = await ctx.supabaseAdmin.rpc('claim_cleanup', { p_request: parsed.data.request })
    if (error) return json(500, { error: 'claim_failed' })
    const claim = Claim.safeParse(data)
    if (!claim.success || !claim.data.found) return json(404, { error: 'no_request' })

    let removed = 0
    for (let start = 0; start < claim.data.names.length; start += BATCH) {
      const batch = claim.data.names.slice(start, start + BATCH)
      const { error: removeError } = await ctx.supabaseAdmin.storage.from('attachments').remove(batch)
      // What is left is found again by the next daily sweep.
      if (removeError) return json(502, { error: 'remove_failed', removed })
      removed += batch.length
    }
    return json(200, { removed })
  }),
}
