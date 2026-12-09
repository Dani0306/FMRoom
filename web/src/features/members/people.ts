import type { Person } from './api.ts'

// How /admin orders people and what it offers for each. Plain functions, tested on their own.

export type PersonAction = 'makeAdmin' | 'makeMember' | 'sendAgain' | 'remove'

export type PersonRow = Person & { avatarUrl: string | null }

/** The name to show: an invited person has none yet, so their email stands in. */
export function personName(person: Pick<Person, 'display_name' | 'email'>): string {
  return person.display_name ?? person.email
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

/** What may be done to a person from this list. None for a removed person; never Remove on my own row. */
export function actionsFor(person: Person, meId: string): PersonAction[] {
  if (person.status === 'removed') return []
  const actions: PersonAction[] = [person.role === 'admin' ? 'makeMember' : 'makeAdmin']
  if (person.status === 'invited') actions.push('sendAgain')
  if (person.id !== meId) actions.push('remove')
  return actions
}
