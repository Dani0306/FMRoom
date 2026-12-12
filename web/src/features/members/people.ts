import type { Person } from './api.ts'

// How /admin orders people and what it offers for each. Plain functions, tested on their own.

export type PersonAction = 'makeAdmin' | 'makeMember' | 'areas' | 'resetPassword' | 'rename' | 'remove'

export type PersonRow = Person & { avatarUrl: string | null }

/** The name to show; an admin gives every person one when creating them (032), the username stands in otherwise. */
export function personName(person: Pick<Person, 'display_name' | 'username' | 'email'>): string {
  return person.display_name ?? person.username ?? person.email
}

const statusOrder = { active: 0, invited: 1, removed: 2 } as const

/** Active people by name, then invited, then removed. */
export function sortPeople<T extends Person>(people: T[], locale: string): T[] {
  return people
    .slice()
    .sort(
      (a, b) =>
        statusOrder[a.status] - statusOrder[b.status] || personName(a).localeCompare(personName(b), locale, { sensitivity: 'base' }),
    )
}

/**
 * What may be done to a person from this list. None for a removed person. Never Reset password
 * (Settings has Change password) nor Remove on my own row.
 */
export function actionsFor(person: Person, meId: string): PersonAction[] {
  if (person.status === 'removed') return []
  // The first admin (A8) is never made member nor removed; a reset and a rename stay.
  const actions: PersonAction[] = person.founder ? ['areas', 'rename'] : [person.role === 'admin' ? 'makeMember' : 'makeAdmin', 'areas', 'rename']
  if (person.id !== meId) actions.push(...(person.founder ? (['resetPassword'] as const) : (['resetPassword', 'remove'] as const)))
  return actions
}
