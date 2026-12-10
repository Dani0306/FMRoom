import { describe, expect, it } from 'vitest'
import { hasActions, messageActions } from './actions.ts'
import type { Message } from './api.ts'

const message = (over: Partial<Message> & { state?: 'sending' | 'failed' } = {}) => ({
  id: 'm',
  channel_id: 'c',
  author_id: 'ana',
  body: 'hola',
  reply_to_id: null,
  created_at: '2026-12-09T10:00:00.000Z',
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  ...over,
})
const member = { myId: 'beto', canModerate: false, readOnly: false, canWrite: true }

describe('messageActions', () => {
  it('my own message: copy, edit, delete', () => {
    expect(messageActions(message(), { ...member, myId: 'ana' })).toEqual(['reply', 'task', 'copy', 'edit', 'delete'])
  })
  it("another's message, as a member: reply and copy", () => {
    expect(messageActions(message(), member)).toEqual(['reply', 'task', 'copy'])
  })
  it('a direct message with someone removed: no reply, but my own can still be edited and deleted', () => {
    expect(messageActions(message(), { ...member, myId: 'ana', canWrite: false })).toEqual(['copy', 'edit', 'delete'])
  })
  it("another's message, as the channel's admin: copy and delete, never edit", () => {
    expect(messageActions(message(), { ...member, canModerate: true })).toEqual(['reply', 'task', 'copy', 'delete'])
  })
  it('an archived channel: only copy, even my own', () => {
    expect(messageActions(message(), { myId: 'ana', canModerate: true, readOnly: true, canWrite: false })).toEqual(['copy'])
  })
  it('a former member\'s message (no author) is never mine', () => {
    expect(messageActions(message({ author_id: null }), { ...member, myId: null })).toEqual(['reply', 'task', 'copy'])
  })
  it('nothing while sending, not sent, or deleted', () => {
    expect(messageActions(message({ state: 'sending' }), { ...member, myId: 'ana' })).toEqual([])
    expect(messageActions(message({ state: 'failed' }), { ...member, myId: 'ana' })).toEqual([])
    expect(messageActions(message({ deleted_at: '2026-12-09T10:01:00.000Z', body: '' }), { ...member, myId: 'ana' })).toEqual([])
    expect(hasActions(message({ state: 'failed' }))).toBe(false)
    expect(hasActions(message())).toBe(true)
  })
})
