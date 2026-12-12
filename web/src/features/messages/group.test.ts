import { describe, expect, it } from 'vitest'
import type { Message } from './api.ts'
import { toListItems } from './group.ts'
import { linkify } from './linkify.ts'
import { mergeForDisplay, restoredOutbox, withMessage, type InfinitePages, type OutboxEntry } from './thread.ts'

const at = (time: string) => new Date(time).toISOString()
const message = (over: Partial<Message>): Message => ({
  id: 'x',
  channel_id: 'c',
  author_id: 'ana',
  body: 'hola',
  reply_to_id: null,
  created_at: at('2026-12-08T10:00:00'),
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  ...over,
})

const notice = (over: Partial<Message>): Message =>
  message({
    body: '',
    kind: 'task',
    task_event: { task_id: 't', action: 'status', title: 'Master', status: 'done', owner_id: 'beto', due_date: null },
    ...over,
  })

describe('toListItems', () => {
  it('draws a membership notice on its own line too (C6)', () => {
    const items = toListItems([
      message({ id: '1', author_id: 'beto', created_at: at('2026-12-08T10:00:00') }),
      message({ id: 'm', author_id: 'caro', body: '', kind: 'member', member_event: { action: 'joined', user_id: 'caro', actor_id: null }, created_at: at('2026-12-08T10:01:00') }),
      message({ id: '2', author_id: 'beto', created_at: at('2026-12-08T10:02:00') }),
    ])
    expect(items.map((item) => (item.kind === 'message' ? `${item.message.id}${item.startsRun ? '*' : ''}` : item.kind))).toEqual(['day', '1*', 'notice', '2*'])
  })
  it('draws a task notice on its own line, ending the run before it, never as news (O7)', () => {
    const items = toListItems(
      [
        message({ id: '1', author_id: 'beto', created_at: at('2026-12-08T10:00:00') }),
        notice({ id: 'n', author_id: 'beto', created_at: at('2026-12-08T10:01:00') }),
        message({ id: '2', author_id: 'beto', created_at: at('2026-12-08T10:02:00') }),
      ],
      new Set(),
      { after: at('2026-12-08T10:00:30'), until: at('2026-12-08T10:05:00'), myId: 'ana' },
    )
    expect(items.map((item) => (item.kind === 'message' ? `${item.message.id}${item.startsRun ? '*' : ''}` : item.kind === 'notice' ? `notice-${item.message.id}` : item.kind))).toEqual([
      'day',
      '1*',
      'notice-n',
      'unread',
      '2*',
    ])
  })

  it('starts a run on a new author, after 5 minutes, and on a new day, with a day separator', () => {
    const items = toListItems([
      message({ id: '1', created_at: at('2026-12-08T10:00:00') }),
      message({ id: '2', created_at: at('2026-12-08T10:04:00') }),
      message({ id: '3', created_at: at('2026-12-08T10:10:00') }),
      message({ id: '4', author_id: 'beto', created_at: at('2026-12-08T10:11:00') }),
      message({ id: '5', author_id: 'beto', created_at: at('2026-12-09T09:00:00') }),
    ])
    expect(items.map((item) => (item.kind === 'message' ? `${item.message.id}${item.startsRun ? '*' : ''}` : item.kind))).toEqual([
      'day',
      '1*',
      '2',
      '3*',
      '4*',
      'day',
      '5*',
    ])
  })
})

describe('toListItems at a page boundary', () => {
  it('the oldest message of a loaded page always starts a run, so an older page never changes it', () => {
    const items = toListItems(
      [message({ id: 'older' }), message({ id: 'boundary', created_at: at('2026-12-08T10:01:00') })],
      new Set(['boundary']),
    )
    expect(items.filter((item) => item.kind === 'message').map((item) => item.kind === 'message' && item.startsRun)).toEqual([true, true])
  })
})

describe('linkify', () => {
  it('turns http(s) addresses into links and leaves the rest as text', () => {
    expect(linkify('mira https://forestmr.com/x, y <b>hola</b>')).toEqual([
      { kind: 'text', text: 'mira ' },
      { kind: 'link', text: 'https://forestmr.com/x', href: 'https://forestmr.com/x' },
      { kind: 'text', text: ', y <b>hola</b>' },
    ])
  })
  it('keeps a closing parenthesis that belongs to the address', () => {
    expect(linkify('(https://es.wikipedia.org/wiki/Salsa_(música))')[1]).toMatchObject({ href: 'https://es.wikipedia.org/wiki/Salsa_(música)' })
  })
  it('does not turn other schemes into links', () => {
    expect(linkify('javascript:alert(1) ftp://x')).toEqual([{ kind: 'text', text: 'javascript:alert(1) ftp://x' }])
  })
})

describe('withMessage', () => {
  const data: InfinitePages = { pages: [[message({ id: 'b', created_at: at('2026-12-08T10:01:00') }), message({ id: 'a' })]], pageParams: [null] }
  it('adds a new message to the newest page, in order', () => {
    const next = withMessage(data, message({ id: 'c', created_at: at('2026-12-08T10:02:00') }))
    expect(next!.pages[0]!.map((m) => m.id)).toEqual(['c', 'b', 'a'])
  })
  it('replaces by id: my own echo or an edit never duplicates', () => {
    const next = withMessage(data, message({ id: 'a', body: 'editado' }))
    expect(next!.pages[0]!.map((m) => m.body)).toEqual(['hola', 'editado'])
  })
  it('leaves an uncached conversation alone', () => {
    expect(withMessage(undefined, message({}))).toBeUndefined()
  })
})

describe('the outbox', () => {
  const entry = (over: Partial<OutboxEntry>): OutboxEntry => ({ ...message({}), state: 'sending', ...over })
  it('shows my unconfirmed messages after the stored ones, and a confirmed one once', () => {
    const data: InfinitePages = { pages: [[message({ id: 'stored' })]], pageParams: [null] }
    const shown = mergeForDisplay(
      data,
      [entry({ id: 'stored', created_at: at('2026-12-08T10:05:00') }), entry({ id: 'mine', created_at: at('2026-12-08T10:06:00') }), entry({ id: 'other', channel_id: 'elsewhere' })],
      'c',
    )
    expect(shown.map((m) => `${m.id}:${m.state ?? 'sent'}`)).toEqual(['stored:sent', 'mine:sending'])
  })
  it('a send that was on its way when the page went away is shown as not sent', () => {
    expect(restoredOutbox([entry({ state: 'sending' }), entry({ id: 'f', state: 'failed' })]).map((e) => e.state)).toEqual(['failed', 'failed'])
  })
})

describe('the unread line', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 9, 10, minute)).toISOString()
  const msg = (id: string, minute: number, author = 'beto') => ({ id, channel_id: 'c', author_id: author, body: id, reply_to_id: null, created_at: at(minute), edited_at: null, deleted_at: null, attachments: [], mentions: [] })
  it('goes above the first message after my read marker that is not mine, which starts its run', () => {
    const items = toListItems([msg('a', 1), msg('b', 2, 'ana'), msg('c', 3), msg('d', 4)], new Set(), { after: at(1), until: at(4), myId: 'ana' })
    const kinds = items.filter((item) => item.kind !== 'day').map((item) => (item.kind === 'message' ? item.message.id : item.kind))
    expect(kinds).toEqual(['a', 'b', 'unread', 'c', 'd'])
    expect(items.find((item) => item.kind === 'message' && item.message.id === 'c')).toMatchObject({ startsRun: true })
  })
  it('not above what arrived while I was here (read as it came)', () => {
    expect(toListItems([msg('a', 1), msg('b', 6)], new Set(), { after: at(1), until: at(1), myId: 'ana' }).some((item) => item.kind === 'unread')).toBe(false)
  })
  it('none when nothing is new, or without a marker', () => {
    expect(toListItems([msg('a', 1)], new Set(), { after: at(5), until: at(5), myId: 'ana' }).some((item) => item.kind === 'unread')).toBe(false)
    expect(toListItems([msg('a', 1)]).some((item) => item.kind === 'unread')).toBe(false)
  })
})
