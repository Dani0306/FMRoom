import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: '2026-12-09T10:05:00.000Z', error: null })))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { rpc } }))
const { applyRead, myChannelsQuery, noteMessage, readThrough, unreadTotal } = await import('./queries.ts')

const row = (over: object = {}) => ({
  id: 'g',
  kind: 'public',
  name: 'general',
  topic: null,
  archived_at: null,
  last_message_at: '2026-12-09T10:00:00.000Z',
  role: 'member',
  notify: 'mentions',
  last_read_at: '2026-12-09T10:00:00.000Z',
  joined_at: '2026-12-01T00:00:00.000Z',
  dm_user_id: null,
  member_count: 3,
  last_message_preview: null,
  last_message_author_id: null,
  unread_count: 0,
  mention_count: 0,
  ...over,
})
const client = (rows: object[]) => {
  // Rows shaped like my_channels(), loosely typed for brevity.
  const query = new QueryClient()
  query.setQueryData(myChannelsQuery.queryKey, rows as never)
  return query
}
const read = (query: QueryClient) => (query.getQueryData(myChannelsQuery.queryKey) as ReturnType<typeof row>[])[0]!
const message = (over: object = {}) => ({ channel_id: 'g', body: 'hola', author_id: 'beto', created_at: '2026-12-09T10:01:00.000Z', deleted_at: null, ...over })

describe('live unread counts', () => {
  it("someone else's new message raises the count; mine and older ones do not", () => {
    const query = client([row()])
    noteMessage(query, message(), 'ana')
    noteMessage(query, message({ author_id: 'ana' }), 'ana')
    noteMessage(query, message({ created_at: '2026-12-09T09:00:00.000Z' }), 'ana')
    expect(read(query).unread_count).toBe(1)
  })
  it('one that mentions me raises the mention count too; reading clears both (O2)', () => {
    const query = client([row({ last_message_at: '2026-12-09T10:01:00.000Z' })])
    noteMessage(query, { ...message(), mentions: ['ana'] }, 'ana')
    noteMessage(query, { ...message(), mentions: ['caro'] }, 'ana')
    expect(read(query)).toMatchObject({ unread_count: 2, mention_count: 1 })
    applyRead(query, 'g', '2026-12-09T10:01:00.000Z')
    expect(read(query)).toMatchObject({ unread_count: 0, mention_count: 0 })
  })
  it('stops at 100, as the sidebar says 99+', () => {
    const query = client([row({ unread_count: 100 })])
    noteMessage(query, message(), 'ana')
    expect(read(query).unread_count).toBe(100)
  })
  it('read up to the newest message: nothing unread; up to an older one: it asks once', () => {
    const query = client([row({ unread_count: 3, last_message_at: '2026-12-09T10:05:00.000Z' })])
    const refetch = vi.spyOn(query, 'invalidateQueries')
    applyRead(query, 'g', '2026-12-09T10:02:00.000Z')
    expect(read(query)).toMatchObject({ last_read_at: '2026-12-09T10:02:00.000Z', unread_count: 3 })
    expect(refetch).toHaveBeenCalledOnce()
    applyRead(query, 'g', '2026-12-09T10:05:00.000Z')
    expect(read(query).unread_count).toBe(0)
    applyRead(query, 'g', '2026-12-09T10:01:00.000Z')
    expect(read(query).last_read_at).toBe('2026-12-09T10:05:00.000Z')
  })
  it("the icon's total leaves out muted and archived conversations", () => {
    expect(unreadTotal([row({ unread_count: 2 }), row({ unread_count: 5, notify: 'none' }), row({ unread_count: 4, archived_at: 'x' }), row({ unread_count: 1 })] as never)).toBe(3)
    expect(unreadTotal(undefined)).toBe(0)
  })
})

describe('readThrough', () => {
  it('clears at once and asks the database only when something was new', async () => {
    rpc.mockClear()
    const query = client([row({ unread_count: 2, last_message_at: '2026-12-09T10:05:00.000Z' })])
    expect(await readThrough(query, 'g', '2026-12-09T10:05:00.000Z')).toBe(true)
    expect(rpc).toHaveBeenCalledWith('mark_read', { p_channel_id: 'g', p_through: '2026-12-09T10:05:00.000Z' })
    expect(read(query).unread_count).toBe(0)
    expect(await readThrough(query, 'g', '2026-12-09T10:05:00.000Z')).toBe(false)
    expect(rpc).toHaveBeenCalledOnce()
  })
})
