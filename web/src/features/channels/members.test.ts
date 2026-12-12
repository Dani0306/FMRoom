import { describe, expect, it } from 'vitest'
import { channelRights, countAdmins, sortMembers, type MemberRow } from './members.ts'

const base = { kind: 'public' as const, archived: false, myRole: 'member' as const, companyAdmin: false, adminCount: 1 }

describe('channelRights', () => {
  it('a member of a public channel adds people, manages nothing, may leave', () => {
    expect(channelRights(base)).toEqual({ canAdd: true, canManage: false, canEdit: false, canLeave: true, lastAdmin: false })
  })
  it('a member of a private channel has no Add control', () => {
    expect(channelRights({ ...base, kind: 'private' }).canAdd).toBe(false)
  })
  it('a channel admin adds, manages and edits a private channel', () => {
    expect(channelRights({ ...base, kind: 'private', myRole: 'admin', adminCount: 2 })).toMatchObject({ canAdd: true, canManage: true, canEdit: true, lastAdmin: false })
  })
  it('a company admin who is a plain member has the admin controls', () => {
    expect(channelRights({ ...base, kind: 'private', companyAdmin: true })).toMatchObject({ canAdd: true, canManage: true, canEdit: true })
  })
  it('the only admin is told they cannot leave', () => {
    expect(channelRights({ ...base, myRole: 'admin', adminCount: 1 }).lastAdmin).toBe(true)
    expect(channelRights({ ...base, myRole: 'admin', adminCount: null }).lastAdmin).toBe(false)
  })
  it('nobody adds to an archived channel', () => {
    expect(channelRights({ ...base, archived: true, myRole: 'admin' }).canAdd).toBe(false)
  })
  it('a direct message offers nothing', () => {
    expect(channelRights({ ...base, kind: 'dm', companyAdmin: true })).toEqual({ canAdd: false, canManage: false, canEdit: false, canLeave: false, lastAdmin: false })
  })
})

describe('sortMembers and countAdmins', () => {
  const row = (id: string, name: string, role: 'admin' | 'member'): MemberRow => ({ id, name, username: null, areas: '', avatarUrl: null, role, isMe: false })
  it('puts admins first, then by name without regard to accents', () => {
    expect(sortMembers([row('c', 'Caro', 'member'), row('z', 'Zoe', 'admin'), row('a', 'Álvaro', 'member')], 'es').map((r) => r.id)).toEqual(['z', 'a', 'c'])
  })
  it('counts admins once the list is known', () => {
    expect(countAdmins(undefined)).toBeNull()
    expect(countAdmins([{ user_id: 'a', role: 'admin', joined_at: '', creator: true }, { user_id: 'b', role: 'member', joined_at: '', creator: false }])).toBe(1)
  })
})
