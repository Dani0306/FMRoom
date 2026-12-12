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
import { pushText, taskText } from './text.ts'

const Body = z.object({ request: z.uuid() })
const Recipient = z.object({ subscription_id: z.uuid(), endpoint: z.url(), p256dh: z.string(), auth: z.string(), locale: z.enum(['es', 'en']) })
const Claim = z.union([
  z.object({ found: z.literal(false) }),
  // A task given to someone (O6).
  z.object({
    found: z.literal(true),
    // `everyone` (O8): optional, so a claim from before it still reads. Zod drops what it does not name.
    task: z.object({ channel_id: z.uuid(), kind: z.enum(['public', 'private', 'dm']), channel_name: z.string().nullable(), actor_name: z.string(), title: z.string(), everyone: z.boolean().optional() }),
    recipients: z.array(Recipient),
  }),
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
    recipients: z.array(Recipient),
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

    const claimed = claim.data
    const { recipients } = claimed
    // A message's notification shares its conversation's tag; a task's has its own, so it never
    // replaces (or is replaced by) the conversation's messages.
    const payloadFor =
      'task' in claimed
        ? (locale: 'es' | 'en') => ({ ...taskText(locale, claimed.task), channel_id: claimed.task.channel_id, tag: `task:${claimed.task.channel_id}` })
        : (locale: 'es' | 'en') => ({ ...pushText(locale, claimed.message), channel_id: claimed.message.channel_id, tag: claimed.message.channel_id })
    const key = await keys.key
    const statuses = await Promise.allSettled(
      recipients.map((recipient) => sendPush(recipient, payloadFor(recipient.locale), keys.vapid, key, { ttl: 3600, urgency: 'high' })),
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
