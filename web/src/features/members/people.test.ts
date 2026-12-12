import { describe, expect, it } from 'vitest'
import { actionsFor, personName, sortPeople } from './people.ts'

const person = (over: Partial<Parameters<typeof personName>[0] & Record<string, unknown>>) => ({
  id: 'x',
  email: 'x@fmroom.test',
  username: 'x',
  display_name: 'X',
  avatar_path: null,
  role: 'member' as const,
  status: 'active' as const,
  founder: false,
  areas: [],
  ...over,
})

describe('personName', () => {
  it('uses the display name an admin gave', () => {
    expect(personName({ display_name: 'Dana', username: 'dana', email: 'dana@users.fmroom.invalid' })).toBe('Dana')
  })
  it('falls back on the username, never the hidden sign-in address', () => {
    expect(personName({ display_name: null, username: 'dana', email: 'dana@users.fmroom.invalid' })).toBe('dana')
  })
})

describe('sortPeople', () => {
  it('lists active people by name, then invited, then removed', () => {
    const list = [
      person({ id: 'r', display_name: 'Ana', status: 'removed' }),
      person({ id: 'i', display_name: null, email: 'b@fmroom.test', status: 'invited' }),
      person({ id: 'z', display_name: 'Zoe' }),
      person({ id: 'a', display_name: 'álvaro' }),
    ]
    expect(sortPeople(list, 'es').map((p) => p.id)).toEqual(['a', 'z', 'i', 'r'])
  })
})

describe('actionsFor', () => {
  it('never offers making the first admin a member, nor removing them (A8)', () => {
    expect(actionsFor(person({ id: 'f', role: 'admin', founder: true }), 'me')).toEqual(['areas', 'rename', 'resetPassword'])
    expect(actionsFor(person({ id: 'me', role: 'admin', founder: true }), 'me')).toEqual(['areas', 'rename'])
  })
  it('offers Make admin and Remove for an active member', () => {
    expect(actionsFor(person({ id: 'b' }), 'me')).toEqual(['makeAdmin', 'areas', 'rename', 'resetPassword', 'remove'])
  })
  it('offers Make member for an admin', () => {
    expect(actionsFor(person({ id: 'b', role: 'admin' }), 'me')).toEqual(['makeMember', 'areas', 'rename', 'resetPassword', 'remove'])
  })
  it('offers the same to a person waiting for their first sign-in', () => {
    expect(actionsFor(person({ id: 'b', status: 'invited' }), 'me')).toEqual(['makeAdmin', 'areas', 'rename', 'resetPassword', 'remove'])
  })
  it('never offers Reset password nor Remove on my own row', () => {
    expect(actionsFor(person({ id: 'me', role: 'admin' }), 'me')).toEqual(['makeMember', 'areas', 'rename'])
  })
  it('offers nothing for a removed person', () => {
    expect(actionsFor(person({ id: 'b', status: 'removed' }), 'me')).toEqual([])
  })
})
