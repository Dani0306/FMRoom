import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase.ts', () => ({ supabase: { rpc } }))
vi.mock('@/features/channels/queries.ts', () => ({ noteMessage: () => {}, refreshMyChannels: () => {} }))
const { loadThrough } = await import('./queries.ts')

const at = (minute: number) => new Date(Date.UTC(2026, 11, 9, 10, minute)).toISOString()
const message = (id: string, minute: number) => ({ id, channel_id: 'c', author_id: 'ana', body: id, reply_to_id: null, reply_to: null, created_at: at(minute), edited_at: null, deleted_at: null, attachments: [], mentions: [] })

function client() {
  const query = new QueryClient()
  query.setQueryData(['messages', 'c'], { pages: [[message('n', 59), message('m', 58)]], pageParams: [null] })
  return query
}

describe('loadThrough', () => {
  it('an original already loaded: no request', async () => {
    rpc.mockClear()
    expect(await loadThrough(client(), 'c', 'm')).toBe('here')
    expect(rpc).not.toHaveBeenCalled()
  })
  it('one further back: one request from the oldest loaded, appended as pages', async () => {
    const query = client()
    const rows = Array.from({ length: 60 }, (_, index) => message(`o${index}`, 50 - index / 100))
    rpc.mockResolvedValueOnce({ data: rows, error: null })
    expect(await loadThrough(query, 'c', 'o55')).toBe('here')
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenLastCalledWith('channel_messages_through', { p_channel_id: 'c', p_before_created_at: at(58), p_before_id: 'm', p_through_id: 'o55' })
    expect((query.getQueryData(['messages', 'c']) as { pages: unknown[][] }).pages.map((page) => page.length)).toEqual([2, 50, 10])
  })
  it('two loads at once (a double press, or an effect run twice) append the rows once (found in O5)', async () => {
    const query = client()
    const rows = Array.from({ length: 60 }, (_, index) => message(`o${index}`, 50 - index / 100))
    rpc.mockResolvedValue({ data: rows, error: null })
    expect(await Promise.all([loadThrough(query, 'c', 'o55'), loadThrough(query, 'c', 'o55')])).toEqual(['here', 'here'])
    rpc.mockReset()
    const ids = (query.getQueryData(['messages', 'c']) as { pages: { id: string }[][] }).pages.flat().map((row) => row.id)
    expect(ids).toHaveLength(62)
    expect(new Set(ids).size).toBe(62)
  })
  it('past the 1,000 cap, or not readable, it says so', async () => {
    rpc.mockResolvedValueOnce({ data: [message('far', 10)], error: null })
    expect(await loadThrough(client(), 'c', 'older')).toBe('tooFar')
    rpc.mockResolvedValueOnce({ data: [], error: null })
    expect(await loadThrough(client(), 'c', 'secret')).toBe('missing')
  })
})
