import { describe, expect, it } from 'vitest'
import type { MyChannel } from './api.ts'
import { byActivity, CHANNEL_TOPIC_LIMIT, filterBrowse, filterRows, fold, listed, sidebarRows, topicsToJoin } from './sidebar.ts'

function channel(over: Partial<MyChannel>): MyChannel {
  return {
    id: 'x',
    kind: 'public',
    name: 'x',
    topic: null,
    archived_at: null,
    last_message_at: null,
    role: 'member',
    notify: 'mentions',
    last_read_at: '2026-12-01T00:00:00Z',
    joined_at: '2026-12-01T00:00:00Z',
    dm_user_id: null,
    member_count: 2,
    last_message_preview: null,
    last_message_author_id: null,
    unread_count: 0,
    mention_count: 0,
    ...over,
  }
}

describe('fold', () => {
  it('ignores accents and capitals', () => {
    expect(fold('Producción ÑANDÚ')).toBe('produccion nandu')
  })
})

describe('byActivity', () => {
  it('puts the last message first, falling back to when I joined', () => {
    const list = [
      channel({ id: 'old', joined_at: '2026-01-01T00:00:00Z' }),
      channel({ id: 'talked', joined_at: '2026-01-01T00:00:00Z', last_message_at: '2026-12-08T10:00:00Z' }),
      channel({ id: 'joined', joined_at: '2026-12-01T00:00:00Z' }),
    ]
    expect(byActivity(list).map((c) => c.id)).toEqual(['talked', 'joined', 'old'])
  })
})

describe('sidebarRows', () => {
  const list = [
    channel({ id: 'g', name: 'general' }),
    channel({ id: 'p', name: 'direccion', kind: 'private', mention_count: 2 }),
    channel({ id: 'a', name: 'viejo', archived_at: '2026-11-01T00:00:00Z' }),
    channel({ id: 'd', kind: 'dm', name: null, dm_user_id: 'beto', notify: 'none', last_message_at: '2026-12-02T00:00:00Z' }),
    channel({ id: 'e', kind: 'dm', name: null, dm_user_id: 'caro' }),
  ]
  const rows = sidebarRows(list, (id) => (id === 'beto' ? 'Beto' : '?'))

  it('splits channels from direct messages and leaves archived channels out', () => {
    expect(rows.channels.map((r) => r.id)).toEqual(['g', 'p'])
    expect(rows.directMessages.map((r) => r.id)).toEqual(['d'])
  })
  it('names a direct message by the other person', () => {
    expect(rows.directMessages[0]).toMatchObject({ name: 'Beto', personId: 'beto', muted: true })
  })
  it('carries the counts', () => {
    expect(rows.channels[1]).toMatchObject({ kind: 'private', mentions: 2 })
  })
  it('lists a direct message with no message only while it is open', () => {
    expect(sidebarRows(list, () => '', 'e').directMessages.map((r) => r.id)).toEqual(['d', 'e'])
  })
})

describe('listed', () => {
  const empty = channel({ id: 'e', kind: 'dm', name: null, dm_user_id: 'caro' })
  it('hides an empty direct message, unless it is the open one', () => {
    expect(listed(empty, null)).toBe(false)
    expect(listed(empty, 'g')).toBe(false)
    expect(listed(empty, 'e')).toBe(true)
    expect(listed({ ...empty, last_message_at: '2026-12-02T00:00:00Z' }, null)).toBe(true)
  })
  it('always lists a channel with no message, and never an archived one', () => {
    expect(listed(channel({ id: 'g' }), null)).toBe(true)
    expect(listed(channel({ id: 'g', archived_at: '2026-12-01T00:00:00Z' }), 'g')).toBe(false)
  })
})

describe('filterRows', () => {
  const rows = sidebarRows([channel({ id: 'p', name: 'Producción' }), channel({ id: 'g', name: 'general' })], () => '').channels
  it('matches part of a name without accents or capitals', () => {
    expect(filterRows(rows, 'PRODUC').map((r) => r.id)).toEqual(['p'])
    expect(filterRows(rows, 'ccion').map((r) => r.id)).toEqual(['p'])
  })
  it('keeps everything for an empty query', () => {
    expect(filterRows(rows, '   ')).toHaveLength(2)
  })
})

describe('topicsToJoin', () => {
  it('joins the most recently active channels, at most the limit, never archived ones', () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      channel({ id: `c${i}`, joined_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() }),
    )
    many.push(channel({ id: 'archived', archived_at: '2026-12-01T00:00:00Z', joined_at: '2027-01-01T00:00:00Z' }))
    const topics = topicsToJoin(many)
    expect(topics).toHaveLength(CHANNEL_TOPIC_LIMIT)
    expect(topics[0]).toBe('c119')
    expect(topics).not.toContain('archived')
    expect(topics).not.toContain('c0')
  })
})

describe('filterBrowse', () => {
  const rows = [
    { id: 'p', name: 'produccion', topic: 'Mezclas y másters' },
    { id: 'e', name: 'eventos', topic: null },
  ]
  it('matches the name or the topic, without accents or capitals', () => {
    expect(filterBrowse(rows, 'PRODUCCIÓN').map((r) => r.id)).toEqual(['p'])
    expect(filterBrowse(rows, 'masters').map((r) => r.id)).toEqual(['p'])
    expect(filterBrowse(rows, '')).toHaveLength(2)
  })
})
