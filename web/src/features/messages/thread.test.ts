import { describe, expect, it } from 'vitest'
import type { Message } from './api.ts'
import { hasMessage, newerFirst, quoteOf, withMessage, withOlderPages, type InfinitePages } from './thread.ts'

const at = (second: number) => new Date(Date.UTC(2026, 11, 9, 10, 0, second)).toISOString()
const message = (id: string, second: number, over: Partial<Message> = {}): Message => ({
  id,
  channel_id: 'c',
  author_id: 'ana',
  body: `texto ${id}`,
  reply_to_id: null,
  reply_to: null,
  created_at: at(second),
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  ...over,
})

describe('quotes', () => {
  const original = message('o', 1, { body: 'x'.repeat(300) })
  it('a quote is the first 140 characters, empty once deleted', () => {
    expect(quoteOf(original)).toEqual({ id: 'o', author_id: 'ana', body: 'x'.repeat(140), created_at: at(1), deleted: false })
    expect(quoteOf({ ...original, body: '', deleted_at: at(5) })).toMatchObject({ body: '', deleted: true })
  })
  it('an edit or a delete of the original reaches every cached reply to it', () => {
    const reply = message('r', 2, { reply_to_id: 'o', reply_to: quoteOf(original) })
    const other = message('x', 3)
    const data: InfinitePages = { pages: [[other, reply], [original]], pageParams: [null, null] }
    const deleted = withMessage(data, { ...original, body: '', deleted_at: at(9) })!
    expect(deleted.pages[0]![1]!.reply_to).toMatchObject({ deleted: true, body: '' })
    expect(deleted.pages[0]![0]).toBe(other)
    const edited = withMessage(data, { ...original, body: 'nuevo', edited_at: at(9) })!
    expect(edited.pages[0]![1]!.reply_to).toMatchObject({ body: 'nuevo', deleted: false })
  })
})

describe('withOlderPages', () => {
  it('appends rows as pages of the given size, each with the cursor that would have fetched it', () => {
    const loaded: InfinitePages = { pages: [[message('n2', 50), message('n1', 40)]], pageParams: [null] }
    const rows = [message('a', 30), message('b', 20), message('c', 10)]
    const next = withOlderPages(loaded, rows, 2)
    expect(next.pages.map((page) => page.map((m) => m.id))).toEqual([['n2', 'n1'], ['a', 'b'], ['c']])
    expect(next.pageParams).toEqual([null, { created_at: at(40), id: 'n1' }, { created_at: at(20), id: 'b' }])
    expect(hasMessage(next, 'c')).toBe(true)
    expect(hasMessage(loaded, 'c')).toBe(false)
  })
})

describe('newerFirst', () => {
  it('orders to the microsecond, as the database does: two notices in one millisecond keep their order (O7)', () => {
    const owner = { id: 'ffff', created_at: '2026-12-12T02:00:21.123401+00:00' }
    const status = { id: '0000', created_at: '2026-12-12T02:00:21.123457+00:00' }
    expect([owner, status].sort(newerFirst).map((m) => m.id)).toEqual(['0000', 'ffff'])
    expect([status, owner].sort(newerFirst).map((m) => m.id)).toEqual(['0000', 'ffff'])
  })
  it('falls back to the id for the same time, and reads a time with fewer digits', () => {
    expect(['a', 'b'].map((id) => ({ id, created_at: '2026-12-12T02:00:21.1Z' })).sort(newerFirst).map((m) => m.id)).toEqual(['b', 'a'])
    expect(newerFirst({ id: 'a', created_at: '2026-12-12T02:00:21.1Z' }, { id: 'b', created_at: '2026-12-12T02:00:21.100001+00:00' })).toBeGreaterThan(0)
  })
})
