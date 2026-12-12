import { expect, test } from './fixtures.ts'
import { API_URL, clientFor, createActivePerson, PUBLISHABLE_KEY, tokenFor } from './local-stack.ts'

// M1, with no screen: two signed-in clients and the database. Fresh people and a fresh channel,
// so the seeded channels keep their order for the other tests.
test('M1: a member receives message_created within a second; a non-member is refused the topic; one id is one message', async () => {
  const [sender, receiver, outsider] = await Promise.all([createActivePerson('snd'), createActivePerson('rcv'), createActivePerson('out')])
  const headers = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${await tokenFor(sender.email, sender.password)}`, 'Content-Type': 'application/json' }
  const channelId = crypto.randomUUID()
  expect((await fetch(`${API_URL}/rest/v1/channels`, { method: 'POST', headers, body: JSON.stringify({ id: channelId, kind: 'public', name: `Mensajes ${channelId.slice(0, 6)}` }) })).status).toBe(201)
  expect((await fetch(`${API_URL}/rest/v1/channel_members`, { method: 'POST', headers, body: JSON.stringify({ channel_id: channelId, user_id: receiver.id }) })).status).toBe(201)

  const { client: senderClient } = await clientFor(sender.email, sender.password)
  const { client: receiverClient } = await clientFor(receiver.email, receiver.password)
  const { client: outsiderClient } = await clientFor(outsider.email, outsider.password)

  // The receiver joins the channel's topic; the outsider is refused it.
  const received: { at: number; payload: Record<string, unknown> }[] = []
  const joined = await new Promise<string>((resolve) =>
    receiverClient
      .channel(`channel:${channelId}`, { config: { private: true } })
      .on('broadcast', { event: 'message_created' }, (message) => received.push({ at: Date.now(), payload: message.payload }))
      .subscribe((status) => {
        if (status !== 'CLOSED') resolve(status)
      }),
  )
  expect(joined).toBe('SUBSCRIBED')
  const refused = await new Promise<string>((resolve) =>
    outsiderClient.channel(`channel:${channelId}`, { config: { private: true } }).subscribe((status) => {
      if (status !== 'CLOSED') resolve(status)
    }),
  )
  expect(refused).not.toBe('SUBSCRIBED')

  // Send, then send the same id again (a retry after a lost answer).
  const id = crypto.randomUUID()
  const sentAt = Date.now()
  const first = await senderClient.rpc('send_message', { p_id: id, p_channel_id: channelId, p_body: 'Hola desde el primero' })
  expect(first.error).toBeNull()
  const again = await senderClient.rpc('send_message', { p_id: id, p_channel_id: channelId, p_body: 'Otra vez' })
  expect(again.error).toBeNull()
  expect((again.data as { body: string }).body).toBe('Hola desde el primero')

  await expect.poll(() => received.length, { timeout: 2000 }).toBe(1)
  expect(received[0]!.at - sentAt).toBeLessThan(1000)
  expect(received[0]!.payload).toMatchObject({ id, channel_id: channelId, body: 'Hola desde el primero', attachments: [], mentions: [] })

  // Stored once.
  // (Messages people wrote: adding the receiver left a membership notice too, C6.)
  const { data: rows } = await receiverClient.from('messages').select('id').eq('channel_id', channelId).eq('kind', 'text')
  expect(rows).toHaveLength(1)
  // The outsider reads none of it.
  const { data: outsiderRows } = await outsiderClient.from('messages').select('id').eq('channel_id', channelId)
  expect(outsiderRows).toEqual([])

  await Promise.all([receiverClient.removeAllChannels(), outsiderClient.removeAllChannels()])
})
