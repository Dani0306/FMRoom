// send-push (O4): tells people about a message on their devices. Called only by the database
// (pg_net, at a message's commit) with a one-time request and no key: claim_push(), which only
// the secret key may run, takes the request once and decides who is told (the levels, never the
// author, a removed person or someone with the conversation in focus). This function writes each
// receiver's text in their language, encrypts it to each device (Web Push, VAPID), sends it, and
// deletes a subscription the push service says is gone. It logs counts only: never a person, an
// address or a word of the message.
import { withSupabase } from 'npm:@supabase/server@1.10.0'
import { z } from 'npm:zod@4.6.7'
import { importVapidKey, sendPush, type Vapid } from '../_shared/web-push.ts'
import { pushText } from './text.ts'

const Body = z.object({ request: z.uuid() })
const Claim = z.union([
  z.object({ found: z.literal(false) }),
  z.object({
    found: z.literal(true),
    message: z.object({
      channel_id: z.uuid(),
      kind: z.enum(['public', 'private', 'dm']),
      channel_name: z.string().nullable(),
      author_name: z.string(),
      first_line: z.string().nullable(),
      images: z.number(),
      files: z.number(),
      voice: z.number(),
    }),
    recipients: z.array(
      z.object({ subscription_id: z.uuid(), endpoint: z.url(), p256dh: z.string(), auth: z.string(), locale: z.enum(['es', 'en']) }),
    ),
  }),
])

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

// One signing key for the life of the worker.
let signing: { vapid: Vapid; key: Promise<CryptoKey> } | null = null
function vapid() {
  if (signing) return signing
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  if (!publicKey || !privateKey || !subject) return null
  const keys = { publicKey, privateKey, subject }
  signing = { vapid: keys, key: importVapidKey(keys) }
  return signing
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
    const parsed = Body.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json(404, { error: 'no_request' })
    // Checked before claiming, so a missing key does not use the request up.
    const keys = vapid()
    if (!keys) return json(500, { error: 'not_configured' })

    const { data, error } = await ctx.supabaseAdmin.rpc('claim_push', { p_request: parsed.data.request })
    if (error) return json(500, { error: 'claim_failed' })
    const claim = Claim.safeParse(data)
    if (!claim.success || !claim.data.found) return json(404, { error: 'no_request' })

    const { message, recipients } = claim.data
    const key = await keys.key
    const statuses = await Promise.allSettled(
      recipients.map((recipient) => {
        const { title, body } = pushText(recipient.locale, message)
        const payload = { title, body, channel_id: message.channel_id, tag: message.channel_id }
        return sendPush(recipient, payload, keys.vapid, key, { ttl: 3600, urgency: 'high' })
      }),
    )

    // A subscription the push service says is gone (404, 410) is deleted; nothing is retried.
    const gone = recipients.filter((_, index) => {
      const result = statuses[index]
      return result?.status === 'fulfilled' && (result.value === 404 || result.value === 410)
    })
    if (gone.length > 0) {
      await ctx.supabaseAdmin.from('push_subscriptions').delete().in('id', gone.map((recipient) => recipient.subscription_id))
    }
    const sent = statuses.filter((result) => result.status === 'fulfilled' && result.value >= 200 && result.value < 300).length
    return json(200, { sent, gone: gone.length, failed: recipients.length - sent - gone.length })
  }),
}
