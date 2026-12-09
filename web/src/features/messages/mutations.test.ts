import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase.ts', () => ({ supabase: { rpc } }))
vi.mock('@/features/channels/queries.ts', () => ({ noteMessage: () => {} }))
const { deliver, resendFailed } = await import('./mutations.ts')
const { OUTBOX_KEY } = await import('./queries.ts')

const entry = {
  id: 'm1',
  channel_id: 'c',
  author_id: 'ana',
  body: 'hola',
  reply_to_id: null,
  created_at: '2026-12-09T10:00:00.000Z',
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  state: 'sending' as const,
}

function client() {
  const query = new QueryClient()
  query.setQueryData(['messages', 'c'], { pages: [[]], pageParams: [null] })
  query.setQueryData(OUTBOX_KEY, [entry])
  return query
}

describe('deliver', () => {
  it('puts the stored message into the conversation, then takes it out of the outbox', async () => {
    const query = client()
    rpc.mockResolvedValueOnce({ data: { ...entry, state: undefined, created_at: '2026-12-09T10:00:01.000Z' }, error: null })
    await deliver(query, entry)
    expect(rpc).toHaveBeenLastCalledWith('send_message', { p_id: 'm1', p_channel_id: 'c', p_body: 'hola' })
    expect((query.getQueryData(['messages', 'c']) as { pages: { id: string }[][] }).pages[0]!.map((m) => m.id)).toEqual(['m1'])
    expect(query.getQueryData(OUTBOX_KEY)).toEqual([])
  })

  it('marks a failed send as not sent and keeps it', async () => {
    const query = client()
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } })
    await deliver(query, entry)
    expect(query.getQueryData(OUTBOX_KEY)).toEqual([{ ...entry, state: 'failed' }])
  })

  it('sends every failed message again when the connection comes back, with the same id', async () => {
    const query = client()
    query.setQueryData(OUTBOX_KEY, [{ ...entry, state: 'failed' }])
    rpc.mockResolvedValueOnce({ data: { ...entry, state: undefined }, error: null })
    resendFailed(query)
    await vi.waitFor(() => expect(query.getQueryData(OUTBOX_KEY)).toEqual([]))
    expect(rpc).toHaveBeenLastCalledWith('send_message', expect.objectContaining({ p_id: 'm1' }))
  })
})
