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
  ...over,
})

describe('personName', () => {
  it('uses the email for an invited person with no name yet', () => {
    expect(personName({ display_name: null, email: 'nuevo@fmroom.test' })).toBe('nuevo@fmroom.test')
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
  it('offers Make admin and Remove for an active member', () => {
    expect(actionsFor(person({ id: 'b' }), 'me')).toEqual(['makeAdmin', 'remove'])
  })
  it('offers Make member for an admin', () => {
    expect(actionsFor(person({ id: 'b', role: 'admin' }), 'me')).toEqual(['makeMember', 'remove'])
  })
  it('offers Send again only to an invited person', () => {
    expect(actionsFor(person({ id: 'b', status: 'invited' }), 'me')).toEqual(['makeAdmin', 'sendAgain', 'remove'])
  })
  it('never offers Remove on my own row', () => {
    expect(actionsFor(person({ id: 'me', role: 'admin' }), 'me')).toEqual(['makeMember'])
  })
  it('offers nothing for a removed person', () => {
    expect(actionsFor(person({ id: 'b', status: 'removed' }), 'me')).toEqual([])
  })
})
